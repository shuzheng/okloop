'use strict'
const identity = require('./identity')

// Keep the cursor for each stream independent. Interleave rows so a backlog in
// one source cannot displace every correction or outcome from the prompt.
module.exports = function review({ query, one, exec }) {
  // Older databases did not keep a separate binding floor. Preserve their
  // current checkpoint once, before new reviews advance it.
  exec(`INSERT OR IGNORE INTO evolution_offsets(loop_id,stream,seq)
    SELECT l.loop_id,'floor:'||l.datasource_id,coalesce(o.seq,0)
    FROM loop_datasources l JOIN flow_config f ON f.id=l.loop_id
    LEFT JOIN evolution_offsets o ON o.loop_id=l.loop_id AND o.stream=l.datasource_id
    WHERE json_extract(f.config,'$.first')='now'`)

  const sessionKey = `coalesce(json_extract(e.raw_json,'$.sessionId'),json_extract(e.raw_json,'$.session_id'),
    json_extract(e.raw_json,'$.conversationId'),json_extract(e.raw_json,'$.threadId'),json_extract(e.raw_json,'$.chatId'))`
  const eventFields = `e.id,e.datasource_id,e.batch_id,e.occurred_at,
    substr(e.content,1,800) content,${sessionKey} session,
    json_extract(s.config_json,'$.ownerId') owner,
    json_extract(s.config_json,'$.personalActivity') activity,e.event_type kind,
    json_extract(e.raw_json,'$.messageId') messageId,${identity.fields}`
  function event({ owner, proxy, activity, messageId, ...e }) {
    const author = identity.author(owner, e.senderId, e.role, proxy)
    const local = activity && author === 'unknown' && e.senderId == null && e.session == null &&
      e.role == null && messageId == null && !/message|chat|agent/i.test(e.kind)
    return { ...e, author: local ? 'activity' : author }
  }
  const actions = ['approve', 'reject', 'edit', 'supplement', 'cancel', 'retry', 'rerun', 'manual_done']
  function gather(c) {
    const out = { events: [], decisions: [], executions: [], feedback: [], updates: [] }
    const streams = []
    function add(group, key, statement, arg, map = r => r) {
      const seq = one('SELECT seq FROM evolution_offsets WHERE loop_id=? AND stream=?', c.id, key)?.seq || 0
      const rows = query(statement + ' ORDER BY seq LIMIT 128', arg, seq)
      streams.push({ group, key, rows, map, index: 0 })
    }
    add('feedback', 'feedback', `SELECT a.rowid seq,a.created_at at,a.id,a.target_id taskId,a.action,
      substr(a.detail_json,1,800) data FROM audit_log a JOIN tasks t ON a.target_type='task'
      AND t.id=a.target_id WHERE t.loop_id=? AND a.rowid>?`, c.id)
    add('executions', 'execution', `SELECT rowid seq,id,task_id taskId,finished_at at,status,
      substr(result,1,600) result,substr(error,1,300) error FROM task_logs
      WHERE loop_id=? AND status!='running' AND rowid>?`, c.id)
    add('decisions', 'analysis', `SELECT rowid seq,id,ended at,
      json_array_length(detail,'$.decisions') count,substr(json_extract(detail,'$.decisions'),1,1400) data
      FROM phase_runs WHERE loop_id=? AND stage='analyze' AND status='succeeded' AND rowid>?`, c.id)
    for (const source of c.sourceIds)
      add('events', source, `SELECT e.rowid seq,${eventFields} FROM events e JOIN datasources s
        ON s.id=e.datasource_id WHERE e.datasource_id=? AND coalesce(json_extract(s.config_json,'$.role'),'')!='context' AND e.rowid>?
        AND NOT EXISTS (SELECT 1 FROM event_batches b WHERE b.datasource_id=e.datasource_id AND b.finished_at IS NULL)`, source, event)
    let remaining = 22000
    let progress
    do {
      progress = false
      for (const stream of streams) {
        const next = stream.rows[stream.index]
        if (!next) continue
        const { seq, ...row } = stream.map(next)
        const size = JSON.stringify(row).length + 1
        if (size > remaining) continue
        out[stream.group].push(row)
        remaining -= size
        stream.index++
        progress = true
      }
    } while (progress)
    for (const { key, index, rows } of streams)
      if (index) out.updates.push([key, rows[index - 1].seq])
    return out
  }

  // Only add earlier turns. Current events stay in the shared input and are
  // referenced by ID. Never cross a source boundary or a first=now checkpoint.
  function conversations(c, events) {
    const groups = new Map()
    for (const e of events) {
      if (e.session == null || e.session === '') continue
      const key = JSON.stringify([e.datasource_id, e.session])
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(e)
    }
    const threads = []
    let remaining = 9500
    for (const rows of groups.values()) {
      const first = rows[0]
      const source = first.datasource_id
      const floor = one('SELECT seq FROM evolution_offsets WHERE loop_id=? AND stream=?',
        c.id, 'floor:' + source)?.seq
      const previous = query(`SELECT ${eventFields} FROM events e JOIN datasources s ON s.id=e.datasource_id
        WHERE e.datasource_id=? AND ${sessionKey}=? AND e.rowid>? AND e.rowid<(SELECT rowid FROM events WHERE id=?)
        AND e.occurred_at BETWEEN ? AND ? ORDER BY e.rowid DESC LIMIT 16`,
        source, first.session, floor ?? 0, first.id, first.occurred_at - 72*3600000, first.occurred_at).map(event)
      if (![...rows, ...previous].some(e => e.author === 'self')) continue
      const thread = { current: rows.map(e => e.id), previous: [] }
      remaining -= JSON.stringify(thread).length
      for (const e of previous) {
        const turn = { id:e.id, author:e.author, senderId:e.senderId, occurred_at:e.occurred_at,
          content:e.content.slice(0,400) }
        const size = JSON.stringify(turn).length + 1
        if (size > remaining) break
        remaining -= size
        thread.previous.unshift(turn)
      }
      threads.push(thread)
      if (remaining < 500) break
    }
    return threads
  }

  // The peer's follow-up corroborates an outcome, never the owner's preference
  // or a second independent practice. Let the model assess the actual wording.
  function outcomes(threads, events, ids, cited) {
    const current = new Map(events.map(e => [e.id,e]))
    const links = []
    for (const thread of threads) {
      const turns = [...thread.previous, ...thread.current.map(id => current.get(id))]
      for (const turn of turns) {
        if (turn.author !== 'other' || !ids.includes(turn.id) || !current.has(turn.id)) continue
        const reply = turns.findLast(e => e.author === 'self' && cited.includes(e.id) &&
          e.occurred_at <= turn.occurred_at && turns.indexOf(e) < turns.indexOf(turn))
        if (reply) links.push({ reply: reply.id, outcome: turn.id })
      }
    }
    return links
  }

  // Reconstruct each task even when the original event or decision was already
  // consumed in an earlier review. Context lookups never move a stream cursor.
  function timelines(c, input) {
    const ids = new Set([...input.feedback, ...input.executions].map(r => r.taskId))
    for (const r of query(`SELECT DISTINCT t.id FROM task_events x JOIN tasks t ON t.id=x.task_id
      WHERE t.loop_id=? AND x.event_id IN (SELECT value FROM json_each(?)) LIMIT 12`,
      c.id, JSON.stringify(input.events.map(e => e.id)))) ids.add(r.id)
    for (const r of query(`SELECT DISTINCT json_extract(d.value,'$.taskId') id
      FROM phase_runs p,json_each(p.detail,'$.decisions') d WHERE p.loop_id=?
      AND p.id IN (SELECT value FROM json_each(?)) LIMIT 12`, c.id, JSON.stringify(input.decisions.map(d => d.id))))
      if (r.id) ids.add(r.id)
    const tasks = []
    let remaining = 14500
    for (const id of [...ids].slice(0, 12)) {
      const task = one(`SELECT id,status,task_type category,substr(content,1,450) content,
        substr(feedback,1,350) feedback FROM tasks WHERE loop_id=? AND id=?`, c.id, id)
      if (!task) continue
      task.events = query(`SELECT ${eventFields} FROM task_events x JOIN events e ON e.id=x.event_id
        JOIN datasources s ON s.id=e.datasource_id WHERE x.task_id=? ORDER BY e.rowid DESC LIMIT 3`, id)
        .map(event).map(e => ({ ...e, content: e.content.slice(0, 300) }))
      task.decisions = query(`SELECT p.id,p.ended at,json_extract(d.value,'$.action') action,
        substr(json_extract(d.value,'$.reason'),1,300) reason,substr(json_extract(d.value,'$.content'),1,250) original
        FROM phase_runs p,json_each(p.detail,'$.decisions') d WHERE p.loop_id=? AND p.stage='analyze'
        AND json_extract(d.value,'$.taskId')=? ORDER BY p.rowid DESC LIMIT 3`, c.id, id)
      task.actions = query(`SELECT id,created_at at,action,substr(detail_json,1,350) data FROM audit_log
        WHERE target_type='task' AND target_id=? ORDER BY rowid DESC LIMIT 5`, id)
      task.attempts = query(`SELECT id,finished_at at,status,substr(result,1,350) result,substr(error,1,200) error
        FROM task_logs WHERE task_id=? AND status!='running' ORDER BY rowid DESC LIMIT 3`, id)
      const size = JSON.stringify(task).length
      if (size > remaining) continue
      tasks.push(task)
      remaining -= size
    }
    return tasks
  }

  // Recheck historical IDs against current ownership and task links. Retries,
  // approvals and related messages about the same task count as one instance.
  function proofs(c, ids, personal) {
    const json = JSON.stringify(ids)
    const groups = new Map()
    for (const a of query(`SELECT a.id,a.action,t.id task FROM audit_log a JOIN tasks t
      ON a.target_type='task' AND a.target_id=t.id WHERE t.loop_id=? AND a.id IN (SELECT value FROM json_each(?))`,
      c.id, json))
      if (actions.includes(a.action)) groups.set(a.id, 'task:' + a.task)
    if (!personal)
      for (const log of query(`SELECT id,task_id FROM task_logs WHERE loop_id=? AND status IN ('failed','succeeded')
        AND id IN (SELECT value FROM json_each(?))`, c.id, json)) groups.set(log.id, 'task:' + log.task_id)
    for (const e of query(`SELECT ${eventFields},(SELECT t.id FROM task_events x JOIN tasks t ON x.task_id=t.id
      WHERE x.event_id=e.id AND t.loop_id=l.loop_id ORDER BY t.rowid LIMIT 1) task
      FROM events e JOIN datasources s ON s.id=e.datasource_id JOIN loop_datasources l ON l.datasource_id=s.id
      WHERE l.loop_id=? AND e.id IN (SELECT value FROM json_each(?))`, c.id, json).map(event)) {
      if (e.author !== 'self' && (personal || e.author !== 'activity')) continue
      const unit = e.session || e.batch_id
      if (e.task || unit) groups.set(e.id, e.task ? 'task:' + e.task : e.datasource_id + ':' + unit)
    }
    return groups
  }
  return { gather, timelines, proofs, conversations, outcomes }
}
