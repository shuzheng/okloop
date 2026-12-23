'use strict'
module.exports = function (ctx) {
  const { register, one, query, exec, ulid, audit, atomic, flow, agents, personal } = ctx
  const active = new Map()
  const task = (id) => {
    const row = one('SELECT * FROM tasks WHERE id=?', id)
    if (!row) throw Error('任务不存在')
    return row
  }
  atomic(() => {
    for (const row of query("SELECT id FROM tasks WHERE status='running'")) {
      const now = Date.now()
      exec(
        "UPDATE tasks SET status='waiting_hitl',uncertain=1,error=?,updated_at=? WHERE id=?",
        '执行结果不确定，请核对后再决定是否继续',
        now,
        row.id,
      )
      exec(
        "UPDATE task_logs SET status='waiting_hitl',error=?,finished_at=? WHERE task_id=? AND status='running'",
        '进程中断',
        now,
        row.id,
      )
      audit('interrupted', 'task', row.id)
    }
  })
  const transitions = {
    approve: [['waiting_hitl'], 'approved'],
    reject: [['waiting_hitl'], 'rejected'],
    cancel: [['running', 'waiting_hitl', 'pending', 'approved'], 'cancelled'],
    supplement: [['waiting_hitl'], 'waiting_hitl'],
    edit: [['pending', 'waiting_hitl', 'approved'], 'waiting_hitl'],
    retry: [['failed'], 'pending'],
    rerun: [['failed', 'succeeded', 'cancelled', 'rejected'], 'pending'],
  }
  for (const [action, [from, next]] of Object.entries(transitions)) {
    register('work.' + action, (id, d) =>
      atomic(() => {
        const row = task(id)
        if (active.has(id) && action !== 'cancel') throw Error('进程正在停止')
        if (!from.includes(row.status)) throw Error('当前状态不允许此操作')
        if (action === 'approve' && row.uncertain && d.verified !== true)
          throw Error('请先核对外部结果并传入 verified=true')
        if (['edit', 'supplement'].includes(action) && (typeof d.text !== 'string' || !d.text.trim()))
          throw Error('请输入内容')
        const feedback =
          action === 'supplement' ? [row.feedback, d.text].filter(Boolean).join('\n') : row.feedback
        const reset = ['rerun', 'retry'].includes(action)
        const now = Date.now()
        exec(
          'UPDATE tasks SET status=?,updated_at=?,content=?,feedback=?,uncertain=?,session_id=?,result=?,error=?,finished_at=? WHERE id=?',
          next,
          now,
          action === 'edit' ? d.text : row.content,
          feedback,
          next === 'waiting_hitl' ? row.uncertain : 0,
          reset ? null : row.session_id,
          reset ? null : row.result,
          reset ? null : row.error,
          ['rejected', 'cancelled'].includes(next) ? now : null,
          id,
        )
        audit(action, 'task', id, { ...d, from: row.status, to: next })
        if (row.status === 'running') active.get(id)?.cancel()
        flow.wake(row.loop_id)
        return task(id)
      }),
    )
  }
  register('work.audit', (id) =>
    query(
      'SELECT * FROM audit_log WHERE (? IS NULL OR target_id=?) ORDER BY rowid DESC LIMIT 200',
      id || null,
      id || null,
    ),
  )
  register('work.list', (id, d) =>
    query(
      'SELECT t.*,l.name AS loopName FROM tasks t JOIN loops l ON t.loop_id=l.id WHERE (? IS NULL OR loop_id=?) AND (? IS NULL OR status=?) ORDER BY t.rowid DESC LIMIT 100 OFFSET ?',
      id || null,
      id || null,
      d.status || null,
      d.status || null,
      Number(d.offset || 0),
    ),
  )
  register('work.inbox', () =>
    query(
      "SELECT t.id,t.loop_id,l.name AS loopName,t.content,t.result,t.uncertain FROM tasks t JOIN loops l ON t.loop_id=l.id WHERE status='waiting_hitl' ORDER BY t.loop_id,t.rowid",
    ),
  )
  register('work.detail', (id) => ({
    ...task(id),
    logs: query('SELECT * FROM task_logs WHERE task_id=? ORDER BY rowid DESC', id),
    events: query(
      'SELECT e.id,e.datasource_id,e.source,e.event_type,e.source_event_id,e.title,e.content,e.url,e.occurred_at,e.ingested_at,e.raw_json FROM events e JOIN task_events r ON r.event_id=e.id WHERE r.task_id=?',
      id,
    ),
  }))
  async function execute(c, t) {
    const prompt = JSON.stringify({
      stage: 'execute',
      skill: personal.context(c.skillId),
      rules: c.executePrompt,
      task: {
        id: t.id,
        content: t.content,
        feedback: t.feedback,
        approved: t.status === 'approved',
        previous: t.result,
      },
      protocol:
        '只输出 JSON {"status":"succeeded|waiting_hitl|failed","result":"结果或需确认的问题"}。需要额外授权时先暂停。禁止扩大权限。',
    })
    const data = { prompt }
    if (t.session_id && t.session_agent === c.executeAgent) data.sessionId = t.session_id
    const id = ulid(),
      now = Date.now()
    const claimed = atomic(() => {
      const { changes } = exec(
        "UPDATE tasks SET status='running',started_at=?,updated_at=?,finished_at=NULL WHERE id=? AND status IN ('pending','approved')",
        now,
        now,
        t.id,
      )
      if (!changes) return false
      exec(
        "INSERT INTO task_logs(id,task_id,loop_id,status,started_at,created_at) VALUES(?,?,?,'running',?,?)",
        id,
        t.id,
        c.id,
        now,
        now,
      )
      return true
    })
    if (!claimed) return null
    let status = 'failed',
      result = null,
      error = null,
      session = t.session_id,
      uncertain = 0,
      job
    try {
      job = agents.invoke(c.executeAgent, data)
      active.set(t.id, job)
      exec(
        'UPDATE task_logs SET agent_run_id=?,session_id=? WHERE id=?',
        job.run.id,
        job.run.sessionId,
        id,
      )
      const r = await job.done
      if (r.status === 'succeeded') session = r.sessionId
      const output = flow.jsonReply(r)
      if (
        !['succeeded', 'waiting_hitl', 'failed'].includes(output.status) ||
        typeof output.result !== 'string'
      )
        throw Error('执行回复无效')
      status = output.status
      result = output.result
    } catch (e) {
      error = e.message
      if (job) {
        status = 'waiting_hitl'
        uncertain = 1
      }
    } finally {
      active.delete(t.id)
    }
    const end = Date.now()
    atomic(() => {
      if (task(t.id).status === 'cancelled') {
        status = 'cancelled'
        error = '用户中断，重跑前核对外部结果'
      }
      exec(
        'UPDATE task_logs SET status=?,result=?,error=?,finished_at=? WHERE id=?',
        status,
        result,
        error,
        end,
        id,
      )
      exec(
        'UPDATE tasks SET status=?,result=?,error=?,updated_at=?,finished_at=?,session_id=?,session_agent=?,uncertain=? WHERE id=?',
        status,
        result,
        error,
        end,
        status === 'waiting_hitl' ? null : end,
        session,
        c.executeAgent,
        uncertain,
        t.id,
      )
    })
    return { id: t.id, status, logId: id }
  }
  flow.ready.execute = (c) =>
    one("SELECT 1 FROM tasks WHERE loop_id=? AND status IN ('approved','pending') LIMIT 1", c.id)
  flow.handlers.execute = async (c) => {
    const rows = query(
      "SELECT id FROM tasks WHERE loop_id=? AND status IN ('approved','pending') ORDER BY status='approved' DESC,rowid LIMIT ?",
      c.id,
      c.batch,
    )
    if (!rows.length) return { skipped: true }
    const profile = agents.command({ action: 'get', id: c.executeAgent })
    if (
      !c.trustExecutor &&
      (profile.type === 'custom' ||
        profile.args.length ||
        !require('./agents')
          .detect()
          .some((p) => p.command === profile.command && p.type === profile.type))
    )
      throw Error('自定义执行程序或附加参数需显式信任')
    const results = []
    for (const row of rows) {
      if (ctx.stopping() || (c.enabled && !flow.get(c.id).enabled)) break
      const t = task(row.id)
      if (!['approved', 'pending'].includes(t.status)) continue
      const result = await execute(c, t)
      if (result) results.push(result)
    }
    return { results }
  }
}
