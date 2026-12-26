'use strict'
module.exports = function items(ctx) {
  const { register, query, one, exec, ulid, atomic } = ctx
  function timeline(id, detail) {
    exec('INSERT INTO item_history VALUES(?,?,?,?)', ulid(), id, Date.now(), JSON.stringify(detail))
  }
  function save(loop, topic, d) {
    const prior = one('SELECT * FROM work_items WHERE loop_id=? AND topic=?', loop, topic)
    const row = { state: 'open', title: topic, ...prior }
    for (const key of ['title', 'progress', 'commitment', 'waiting_for', 'state', 'follow_at', 'deadline']) {
      if (d[key] === undefined) continue
      if (['deadline', 'follow_at'].includes(key)) {
        if (d[key] != null && (!Number.isSafeInteger(d[key]) || d[key] <= 0))
          throw Error('跟进时间使用毫秒时间戳')
        row[key] = d[key]
      } else if (typeof d[key] === 'string') row[key] = d[key].slice(0, 600)
    }
    if (!['open', 'waiting', 'done'].includes(row.state)) throw Error('事项状态无效')
    if (row.state === 'done') row.follow_at = null
    if (!row.follow_at && row.deadline > Date.now() && row.state !== 'done' && d.follow_at === undefined)
      row.follow_at = row.deadline
    const id = prior?.id || ulid()
    exec(
      `INSERT INTO work_items VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
      title=excluded.title,progress=excluded.progress,state=excluded.state,commitment=excluded.commitment,
      waiting_for=excluded.waiting_for,follow_at=excluded.follow_at,deadline=excluded.deadline,updated=excluded.updated`,
      id,
      loop,
      topic,
      row.title,
      row.progress ?? null,
      row.state,
      row.commitment ?? null,
      row.waiting_for ?? null,
      row.follow_at ?? null,
      row.deadline ?? null,
      Date.now(),
    )
    timeline(id, { progress: row.progress, state: row.state, followAt: row.follow_at })
    return id
  }
  register('items.list', (id, d) =>
    query(
      'SELECT * FROM work_items WHERE loop_id=? ORDER BY updated DESC LIMIT 100 OFFSET ?',
      id,
      d.offset || 0,
    ),
  )
  register('items.detail', (id) => ({
    ...one('SELECT * FROM work_items WHERE id=?', id),
    events: query(
      'SELECT e.id,e.title,e.occurred_at FROM events e JOIN item_events x ON x.event_id=e.id WHERE item_id=? ORDER BY occurred_at',
      id,
    ),
    tasks: query(
      'SELECT t.id,t.status,t.result FROM tasks t JOIN item_tasks x ON t.id=x.task_id WHERE item_id=?',
      id,
    ),
    history: query('SELECT at,detail FROM item_history WHERE item_id=? ORDER BY rowid', id),
  }))
  register('items.update', (id, d) =>
    atomic(() => {
      const r = one('SELECT * FROM work_items WHERE id=?', id)
      if (!r) throw Error('事项不存在')
      const result = save(r.loop_id, r.topic, d)
      ctx.audit('item_update', 'item', id, d)
      ctx.flow.wake(r.loop_id)
      return result
    }),
  )
  function due(c) {
    return one(
      `SELECT i.*,e.id event FROM work_items i JOIN item_events x ON i.id=x.item_id
      JOIN events e ON x.event_id=e.id JOIN loop_datasources l ON l.loop_id=i.loop_id AND l.datasource_id=e.datasource_id
      JOIN datasources s ON s.id=e.datasource_id WHERE i.loop_id=? AND i.state!='done' AND i.follow_at<=?
      AND coalesce(json_extract(s.config_json,'$.recordOnly'),0)=0 ORDER BY i.follow_at,e.rowid DESC LIMIT 1`,
      c.id,
      Date.now(),
    )
  }
  function link(c, d, events, follow) {
    if (d.outcome === 'skipped' && !d.taskId) return
    const item = d.item || {}
    const topic = String(follow?.topic || item.topic || d.key || '')
      .trim()
      .slice(0, 240)
    if (!topic || (!d.taskId && !item.topic && !follow)) return
    const first = events.find((e) => d.eventIds.includes(e.id))
    const delta = { ...item }
    if (!one('SELECT 1 FROM work_items WHERE loop_id=? AND topic=?', c.id, topic))
      delta.title ||= (d.content || first?.title || topic).split('\n')[0]
    if (follow || delta.follow_at <= Date.now())
      delta.follow_at = delta.follow_at > Date.now() ? delta.follow_at : null
    const id = save(c.id, topic, delta)
    for (const eid of d.eventIds) exec('INSERT OR IGNORE INTO item_events VALUES(?,?)', id, eid)
    if (d.taskId) exec('INSERT OR IGNORE INTO item_tasks VALUES(?,?)', id, d.taskId)
    d.itemId = id
  }
  function result(task, status, message) {
    for (const { item_id: id } of query('SELECT item_id FROM item_tasks WHERE task_id=?', task)) {
      timeline(id, { task, status, message })
      exec(
        'UPDATE work_items SET progress=?,updated=? WHERE id=?',
        status + ' ' + String(message || '').slice(0, 500),
        Date.now(),
        id,
      )
    }
  }
  ctx.items = { link, due, result }
}
