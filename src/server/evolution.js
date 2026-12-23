'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const file = 'references/okloop.md'
function redact(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 600) throw Error('经验须为 1–600 字符')
  return text
    .trim()
    .replace(/\s+/g, ' ')
    .replace(
      /(?:https?:\/\/|secret:\/\/|\/Users\/|\/home\/)\S+|[\w.+-]+@[\w.-]+|\b\d{7,}\b|(?:bearer\s+|(?:password|secret|token|api[_-]?key)\s*[:=]\s*|sk-)[^ ]+/gi,
      '[已脱敏]',
    )
    .replace(/[<>]/g, '')
}
function diff(a, b) {
  const prev = new Set((a || '').split('\n')),
    next = new Set((b || '').split('\n'))
  return [
    ...[...prev].filter((x) => x && !next.has(x)).map((x) => '- ' + x),
    ...[...next].filter((x) => x && !prev.has(x)).map((x) => '+ ' + x),
  ].join('\n')
}
module.exports = function (ctx) {
  const { register, query, exec, one, atomic, flow, personal, ulid, agents, audit } = ctx
  function current(root) {
    return fs.existsSync(personal.safe(root, file)) ? personal.read(root, file) : null
  }
  function get(id) {
    const p = one('SELECT * FROM patches WHERE id=?', id)
    if (!p) throw Error('变更不存在')
    return { ...p, detail: JSON.parse(p.detail), diff: diff(p.before_text, p.after_text) }
  }
  function propose(skill, loopId, entries) {
    const before = current(skill.root)
    let after = before ?? '# OkLoop 经验\n'
    for (const entry of entries) {
      const marker = '- [' + entry.id + '] '
      after = after
        .split('\n')
        .filter((l) => !l.startsWith(marker))
        .join('\n')
      if (!entry.forget)
        after += (after.endsWith('\n') ? '' : '\n') + marker + entry.topic + ' · ' + entry.body + '\n'
    }
    if (after === before) return null
    if (Buffer.byteLength(after) > 512 * 1024) throw Error('经验文件过大')
    const id = ulid()
    exec(
      'INSERT INTO patches VALUES(?,?,?,?,?,?,?,?,?)',
      id,
      skill.id,
      loopId,
      skill.root,
      before,
      after,
      'pending',
      Date.now(),
      JSON.stringify({ entries }),
    )
    return id
  }
  function finishWrite(p, rollback) {
    const status = rollback ? 'rolled_back' : 'applied'
    atomic(() => {
      exec(
        "UPDATE patches SET status=?, detail=json_remove(detail,'$.rollback') WHERE id=?",
        status,
        p.id,
      )
      for (const entry of p.detail.entries)
        exec(
          'UPDATE lessons SET state=? WHERE id=?',
          rollback ? 'candidate' : entry.forget ? 'forgotten' : 'applied',
          entry.id,
        )
      audit(status, 'evolution', p.id)
    })
    return status
  }
  function recoverWrite(id) {
    const p = get(id)
    // Older writes have no direction marker. Only an already applied patch could be rolling back.
    const rollback =
      p.detail.rollback ??
      !!one(
        "SELECT 1 FROM audit_log WHERE target_type='evolution' AND target_id=? AND action='applied'",
        id,
      )
    let matches = false
    try {
      if (personal.get(p.skill_id).root === p.root)
        matches = current(p.root) === (rollback ? p.before_text : p.after_text)
    } catch {
      // A missing Skill or inaccessible file must not prevent service startup.
    }
    if (matches) return finishWrite(p, rollback)
    // Preserve external edits. The normal retry path still checks the original content and permissions.
    const status = rollback ? 'applied' : 'pending'
    atomic(() => {
      exec("UPDATE patches SET status=?,detail=json_remove(detail,'$.rollback') WHERE id=?", status, id)
      audit('recover', 'evolution', id, { status })
    })
  }
  for (const { id } of query("SELECT id FROM patches WHERE status='writing'")) recoverWrite(id)

  function write(id, rollback = false) {
    const p = get(id),
      skill = personal.get(p.skill_id)
    if (p.status !== (rollback ? 'applied' : 'pending')) throw Error('变更状态不允许')
    if (
      skill.root !== p.root ||
      skill.readonly.some((s) => {
        const key = s.replace(/\/$/, '')
        return file === key || file.startsWith(key + '/') || path.matchesGlob(file, key)
      })
    )
      throw Error('只读或目录已改变')
    if (!rollback)
      for (const entry of p.detail.entries) {
        const lesson = one('SELECT state,body FROM lessons WHERE id=?', entry.id)
        if (!entry.forget && (lesson?.state !== 'verified' || lesson.body !== entry.body))
          throw Error('候选已变化，请重新检查')
      }
    const target = personal.safe(skill.root, file)
    const from = rollback ? p.after_text : p.before_text,
      to = rollback ? p.before_text : p.after_text
    if (current(skill.root) !== from) throw Error('文件已变化，请复核差异')
    const git = (...args) => personal.git(skill.root, ...args)
    if (skill.commit && git('status', '--porcelain', '--', file)) throw Error('目标文件存在未提交修改')
    const dir = path.dirname(target)
    fs.mkdirSync(dir, { recursive: true })
    const tmp = target + '.' + ulid()
    if (to !== null) fs.writeFileSync(tmp, to, { flag: 'wx', mode: 0o600 })
    try {
      if (current(skill.root) !== from) throw Error('写入冲突')
      exec(
        "UPDATE patches SET status='writing',detail=json_set(detail,'$.rollback',json(?)) WHERE id=?",
        JSON.stringify(rollback),
        id,
      )
      try {
        if (to === null) fs.unlinkSync(target)
        else fs.renameSync(tmp, target)
      } catch (error) {
        recoverWrite(id)
        throw error
      }
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp)
    }
    const status = finishWrite(p, rollback)
    if (skill.commit) {
      try {
        git('add', '--', file)
        git('commit', '--only', '-m', 'OkLoop ' + status + ' ' + id, '--', file)
        p.detail.commit = git('rev-parse', 'HEAD')
        if (skill.push) git('push')
      } catch (e) {
        p.detail.gitError = e.message.slice(0, 500)
      }
      exec('UPDATE patches SET detail=? WHERE id=?', JSON.stringify(p.detail), id)
    }
    return get(id)
  }
  function gather(c) {
    const updates = []
    let remaining = 22000
    function stream(key, sql, args = []) {
      const seq =
        one('SELECT seq FROM evolution_offsets WHERE loop_id=? AND stream=?', c.id, key)?.seq || 0
      const rows = []
      if (remaining < 100) return rows
      for (const row of query(sql, ...args, seq, c.batch)) {
        const size = JSON.stringify(row).length + 1
        if (size > remaining) break
        rows.push(row)
        remaining -= size
      }
      if (rows.length) updates.push([key, rows.at(-1).seq])
      return rows
    }
    const events = c.sourceIds.flatMap((source) =>
      stream(
        source,
        "SELECT rowid seq,id,substr(content,1,800) content,json_extract(raw_json,'$.role') role FROM events WHERE datasource_id=? AND rowid>? ORDER BY rowid LIMIT ?",
        [source],
      ),
    )
    const decisions = stream(
      'analysis',
      "SELECT rowid seq,id,substr(detail,1,1500) data FROM phase_runs WHERE loop_id=? AND stage='analyze' AND status='succeeded' AND rowid>? ORDER BY rowid LIMIT ?",
      [c.id],
    )
    const executions = stream(
      'execution',
      "SELECT rowid seq,id,task_id,status,substr(result,1,800) result FROM task_logs WHERE loop_id=? AND status!='running' AND rowid>? ORDER BY rowid LIMIT ?",
      [c.id],
    )
    const feedback = stream(
      'feedback',
      "SELECT a.rowid seq,a.id,a.target_id,a.action,substr(a.detail_json,1,800) data FROM audit_log a JOIN tasks t ON a.target_type='task' AND a.target_id=t.id WHERE t.loop_id=? AND a.rowid>? ORDER BY a.rowid LIMIT ?",
      [c.id],
    )
    return { updates, events, decisions, executions, feedback }
  }
  flow.ready.evolve = (c) => gather(c).updates.length > 0
  flow.handlers.evolve = async (c, record) => {
    const { updates, ...input } = gather(c)
    if (!updates.length) return { skipped: true }
    const skill = personal.get(c.skillId)
    const tasks = query(
      'SELECT id,status,substr(content,1,500) content FROM tasks WHERE loop_id=? ORDER BY updated_at DESC LIMIT 20',
      c.id,
    )
    const candidates = query(
      "SELECT topic,body FROM lessons WHERE skill_id=? AND state='candidate' LIMIT 30",
      skill.id,
    )
    const payload = {
      stage: 'evolve',
      rules: c.evolvePrompt,
      skill: personal.context(c.skillId),
      tasks,
      candidates,
      ...input,
      protocol:
        '只输出 JSON {"lessons":[{"topic":"稳定主题","body":"可复用且无个人信息的经验","evidence":["事件或人工反馈 id"]}]}。无经验返回空数组。区分用户和助手，决策及执行输出不能当作用户偏好。不要写文件或改变权限。',
    }
    let prompt = JSON.stringify(payload)
    for (const rows of [tasks, candidates]) {
      while (prompt.length > 65536 && rows.length) {
        rows.length = Math.floor(rows.length / 2)
        prompt = JSON.stringify(payload)
      }
    }
    const run = await agents.invoke(c.evolveAgent, { prompt }).done
    const { lessons } = flow.jsonReply(run)
    if (!Array.isArray(lessons) || lessons.length > 50) throw Error('经验格式无效')
    const evidence = new Set(
      [
        ...input.events.filter((e) => !['assistant', 'system', 'tool', 'agent'].includes(e.role)),
        ...input.feedback,
      ].map((r) => r.id),
    )
    const entries = [],
      seen = new Set()
    if (personal.get(c.skillId).root !== skill.root) throw Error('Skill 已变更')
    const result = atomic(() => {
      for (const l of lessons) {
        const topic = redact(l.topic),
          body = redact(l.body)
        if (
          seen.has(topic) ||
          !Array.isArray(l.evidence) ||
          !l.evidence.length ||
          !l.evidence.every((id) => evidence.has(id))
        )
          throw Error('主题重复或依据无效')
        seen.add(topic)
        const old = one('SELECT * FROM lessons WHERE skill_id=? AND topic=?', skill.id, topic)
        if (old && old.body === body && ['forgotten', 'rejected', 'applied'].includes(old.state)) continue
        const id = old?.id || ulid()
        const ids = [...new Set([...(old?.body === body ? JSON.parse(old.evidence) : []), ...l.evidence])]
        const ready = ids.length >= 2
        exec(
          'INSERT INTO lessons VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,evidence=excluded.evidence,state=excluded.state',
          id,
          skill.id,
          topic,
          body,
          JSON.stringify(ids),
          ready ? 'verified' : 'candidate',
        )
        if (ready) entries.push({ id, topic, body, evidence: ids })
      }
      for (const [stream, seq] of updates)
        exec(
          'INSERT INTO evolution_offsets VALUES(?,?,?) ON CONFLICT(loop_id,stream) DO UPDATE SET seq=excluded.seq',
          c.id,
          stream,
          seq,
        )
      const patch = entries.length ? propose(skill, c.id, entries) : null
      const detail = { patch, observations: lessons.length, agentRunId: run.id }
      record('succeeded', detail)
      return detail
    })
    if (result.patch && !personal.get(c.skillId).approval) result.applied = write(result.patch)
    return result
  }
  register('evolution.list', (id) =>
    query(
      'SELECT id,skill_id,loop_id,status,created FROM patches WHERE (? IS NULL OR skill_id=?) ORDER BY rowid DESC LIMIT 100',
      id || null,
      id || null,
    ),
  )
  register('evolution.lessons', (id) => query('SELECT * FROM lessons WHERE skill_id=?', id))
  register('evolution.detail', get)
  register('evolution.approve', (id) => write(id))
  register('evolution.rollback', (id) => write(id, true))
  register('evolution.reject', (id) =>
    atomic(() => {
      const p = get(id)
      if (p.status !== 'pending') throw Error('仅可拒绝待确认的变更')
      exec("UPDATE patches SET status='rejected' WHERE id=?", id)
      for (const entry of p.detail.entries)
        if (!entry.forget)
          exec(
            "UPDATE lessons SET state='rejected' WHERE id=? AND state='verified' AND body=?",
            entry.id,
            entry.body,
          )
      audit('reject', 'evolution', id)
      return get(id)
    }),
  )
  register('evolution.forget', (id) => {
    const lesson = one('SELECT * FROM lessons WHERE id=?', id)
    if (!lesson) throw Error('经验不存在')
    const skill = personal.get(lesson.skill_id)
    if (!current(skill.root)?.includes('- [' + id + '] ')) {
      exec("UPDATE lessons SET state='forgotten' WHERE id=?", id)
      return { id }
    }
    return { patch: propose(skill, null, [{ id, forget: true }]) }
  })
  ctx.redact = redact
}
