'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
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
  function check(id) {
    const row = one('SELECT * FROM task_checks WHERE task_id=?', id)
    return row ? { risk: JSON.parse(row.request), evidence: JSON.parse(row.evidence) } : {}
  }
  register('work.authorize', (id, d) =>
    atomic(() => {
      const t = task(id),
        risk = check(id).risk
      if (
        t.status !== 'waiting_hitl' ||
        !risk ||
        risk.id !== d.requestId ||
        t.uncertain ||
        risk.version !== t.updated_at
      )
        throw Error('请重新核对任务和风险操作')
      const now = Date.now()
      exec('UPDATE task_checks SET grant_until=? WHERE task_id=?', now + 300000, id)
      exec("UPDATE tasks SET status='approved',updated_at=?,retry_at=NULL WHERE id=?", now, id)
      audit('authorize', 'task', id, { requestId: risk.id, until: now + 300000 })
      flow.wake(t.loop_id)
      return task(id)
    }),
  )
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
        if (action === 'approve' && check(id).risk) throw Error('危险操作需单独授权，请查看任务详情')
        if (action === 'approve' && row.uncertain && d.verified !== true)
          throw Error('请先核对外部结果并传入 verified=true')
        if (['edit', 'supplement'].includes(action) && (typeof d.text !== 'string' || !d.text.trim()))
          throw Error('请输入内容')
        const feedback =
          action === 'supplement' ? [row.feedback, d.text].filter(Boolean).join('\n') : row.feedback
        const reset = ['rerun', 'retry'].includes(action)
        const now = Date.now()
        exec(
          'UPDATE tasks SET status=?,updated_at=?,content=?,feedback=?,uncertain=?,session_id=?,result=?,error=?,finished_at=?,attempts=?,retry_at=? WHERE id=?',
          next,
          now,
          action === 'edit' ? d.text : row.content,
          feedback,
          next === 'waiting_hitl' ? row.uncertain : 0,
          reset ? null : row.session_id,
          reset ? null : row.result,
          reset ? null : row.error,
          ['rejected', 'cancelled'].includes(next) ? now : null,
          reset ? 0 : row.attempts,
          next === 'approved' || reset ? null : row.retry_at,
          id,
        )
        exec('DELETE FROM task_checks WHERE task_id=?', id)
        ctx.items.result(id, next, d.text)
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
  // A person already did the work: record it as done without calling an Agent.
  // The note becomes the result, and the execution record feeds self-evolution as a human-handled sample.
  register('work.done', (id, d = {}) =>
    atomic(() => {
      const row = task(id)
      if (active.has(id) || row.status === 'running') throw Error('任务正在执行，请先取消')
      if (!['waiting_hitl', 'pending', 'approved', 'failed'].includes(row.status))
        throw Error('当前状态不允许此操作')
      if (d.text != null && typeof d.text !== 'string') throw Error('text 必须是字符串')
      const text = (d.text || '').trim()
      const result = text ? '人工已处理：' + text : '人工已处理'
      const now = Date.now()
      exec(
        "UPDATE tasks SET status='succeeded',updated_at=?,finished_at=?,result=?,error=NULL,uncertain=0,retry_at=NULL,feedback=? WHERE id=?",
        now,
        now,
        result,
        text ? [row.feedback, text].filter(Boolean).join('\n') : row.feedback,
        id,
      )
      exec(
        "INSERT INTO task_logs(id,task_id,loop_id,status,started_at,finished_at,result,created_at) VALUES(?,?,?,'succeeded',?,?,?,?)",
        ulid(),
        id,
        row.loop_id,
        now,
        now,
        result,
        now,
      )
      ctx.items.result(id, 'succeeded', result)
      audit('manual_done', 'task', id, { text, from: row.status, to: 'succeeded' })
      flow.wake(row.loop_id)
      return task(id)
    }),
  )
  // A person can move a task to another rule; its permissions and execution notes follow the rule.
  register('work.retype', (id, d) =>
    atomic(() => {
      const row = task(id)
      if (active.has(id)) throw Error('进程正在停止')
      if (!['waiting_hitl', 'pending', 'approved', 'failed'].includes(row.status))
        throw Error('当前状态不允许此操作')
      const c = flow.get(row.loop_id)
      const type = flow.typeOf(c, d.type)
      if (!type) throw Error('规则不存在：' + d.type)
      if (type.key === row.task_type) return task(id)
      exec('UPDATE tasks SET task_type=?,updated_at=? WHERE id=?', type.key, Date.now(), id)
      exec('DELETE FROM task_checks WHERE task_id=?', id)
      audit('retype', 'task', id, { from: row.task_type, to: type.key, name: type.name })
      return task(id)
    }),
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
  register('work.inbox', () => {
    const loops = new Map()
    return query(
      "SELECT t.id,t.loop_id,l.name AS loopName,t.task_type,t.content,t.result,t.uncertain,t.created_at FROM tasks t JOIN loops l ON t.loop_id=l.id WHERE status='waiting_hitl' ORDER BY t.loop_id,t.rowid",
    ).map((t) => {
      if (!loops.has(t.loop_id)) {
        let list = []
        try {
          list = flow
            .get(t.loop_id)
            .taskTypes.map(({ key, name, access, confirm }) => ({ key, name, access, confirm }))
        } catch {}
        loops.set(t.loop_id, list)
      }
      const types = loops.get(t.loop_id)
      return { ...t, ...check(t.id), typeName: types.find((x) => x.key === t.task_type)?.name || null, types }
    })
  })
  register('work.detail', (id) => ({
    ...task(id),
    ...check(id),
    logs: query('SELECT * FROM task_logs WHERE task_id=? ORDER BY rowid DESC', id),
    events: query(
      'SELECT e.id,e.datasource_id,e.source,e.event_type,e.source_event_id,e.title,e.content,e.url,e.occurred_at,e.ingested_at,e.raw_json FROM events e JOIN task_events r ON r.event_id=e.id WHERE r.task_id=?',
      id,
    ),
  }))
  // Inferred categories grant no external write privileges.
  function route(c, t) {
    const type = flow.typeOf(c, t.task_type)
    return {
      type,
      agentId: type?.agentId || c.executeAgent,
      access: type ? type.access : 'read',
      allowedTools: type?.allowedTools || [],
    }
  }
  async function execute(c, t, plan) {
    const skill = personal.context(c.skillId)
    const grant = one('SELECT * FROM task_checks WHERE task_id=?', t.id)
    const authorized =
      t.status === 'approved' && grant?.grant_until > Date.now() ? JSON.parse(grant.request) : null
    const prompt = JSON.stringify({
      stage: 'execute',
      authorizedOperation: authorized?.operation,
      verification:
        '外部写操作成功必须提供 evidence 数组，每项含 type、id 和工具结果中原样出现的 url 或 receipt（至少四个字符的回执编号），完成后回查核验。未写入时说明原因并给 noEffect:true。失败但不能确定副作用时返回 waiting_hitl。',
      skill,
      rules: c.executePrompt,
      ...(flow.ruleNotes(c) ? { ruleNotes: flow.ruleNotes(c) } : {}),
      category: t.task_type?.replace(/^(auto:)+/, ''),
      access: plan.access,
      taskType: plan.type ? { key: plan.type.key, name: plan.type.name, rules: plan.type.prompt } : null,
      task: {
        id: t.id,
        content: t.content,
        feedback: t.feedback,
        approved: t.status === 'approved',
        attempt: t.attempts + 1,
        previous: t.result,
        previousError: t.error,
      },
      events: query(
        'SELECT e.id,e.datasource_id,e.occurred_at,substr(e.title,1,200) title,substr(e.content,1,1500) content,substr(e.raw_json,1,1500) raw FROM events e JOIN task_events r ON r.event_id=e.id WHERE r.task_id=? LIMIT 10',
        t.id,
      ),
      idempotencyKey: 'okloop-' + t.id,
      protocol:
        '根据实际目标自行选择 Skill 的工作流、工具说明和模板，完成可验证的工作，无需预设分类。只输出 JSON {"status":"succeeded|waiting_hitl|failed","result":"结果或需确认的问题"}。外部操作前先用 idempotencyKey 检查是否已经做过，已完成就直接返回 succeeded，不要重复发送或创建。access=write 时可以使用完成任务所需的工具。删除系统或用户目录、擦除磁盘、关机重启、强制改写 Git、删除数据库或集群资源、改写凭据路径这类破坏性操作会被拦截；被拦截时返回 waiting_hitl，写明要做的操作。access=read 时只做只读查询。可用只读工具按 skill.index 或 skill.references 按需读取资料，忽略 schedules 定时任务。事实不足或需要本人决定时返回 waiting_hitl。',
    })
    const data = { prompt }
    if (t.session_id && t.session_agent === plan.agentId) data.sessionId = t.session_id
    const id = ulid(),
      now = Date.now()
    const claimed = atomic(() => {
      const { changes } = exec(
        "UPDATE tasks SET status='running',attempts=attempts+1,retry_at=NULL,started_at=?,updated_at=?,finished_at=NULL WHERE id=? AND status IN ('pending','approved')",
        now,
        now,
        t.id,
      )
      if (!changes) return false
      exec('DELETE FROM task_checks WHERE task_id=?', t.id)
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
      job,
      guardFile,
      risk = null,
      evidence = []
    try {
      guardFile = path.join(os.tmpdir(), 'okloop-guard-' + id)
      fs.writeFileSync(guardFile, '', { mode: 0o600, flag: 'wx' })
      job = agents.invoke(plan.agentId, data, {
        access: plan.access,
        dirs: [skill.root],
        env: {
          OKLOOP_GUARD_FILE: guardFile,
          OKLOOP_GRANT: authorized
            ? JSON.stringify({ operation: authorized.operation, until: grant.grant_until })
            : '',
        },
      })
      active.set(t.id, job)
      exec('UPDATE task_logs SET agent_run_id=?,session_id=? WHERE id=?', job.run.id, job.run.sessionId, id)
      const r = await job.done
      if (r.status === 'succeeded') session = r.sessionId
      const blocked = fs.readFileSync(guardFile, 'utf8').trim()
      if (blocked) risk = { id: ulid(), ...JSON.parse(blocked.split('\n')[0]) }
      const output = risk ? { status: 'waiting_hitl', result: risk.reason } : flow.jsonReply(r)
      if (
        !['succeeded', 'waiting_hitl', 'failed'].includes(output.status) ||
        typeof output.result !== 'string'
      )
        throw Error('执行回复无效')
      status = output.status
      result = output.result
      if (risk) result = '危险操作需单独授权：' + risk.reason
      evidence = (Array.isArray(output.evidence) ? output.evidence : [])
        .filter(
          (x) =>
            x &&
            typeof x.type === 'string' &&
            x.type.trim() &&
            ['string', 'number'].includes(typeof x.id) &&
            String(x.id).trim() &&
            (/^(https?):\/\//.test(x.url) || (typeof x.receipt === 'string' && x.receipt.trim())),
        )
        .slice(0, 12)
      if (
        plan.access === 'write' &&
        evidence.length &&
        agents.command({ action: 'get', id: plan.agentId }).type === 'claude'
      ) {
        const file = guardFile + '.receipts'
        const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : []
        for (const e of evidence)
          e.matched = lines.some(
            (line) =>
              line.includes(String(e.id)) &&
              [e.url, e.receipt].some((v) => typeof v === 'string' && v.length >= 4 && line.includes(v)),
          )
        if (status === 'succeeded' && evidence.some((e) => !e.matched)) {
          status = 'waiting_hitl'
          uncertain = 1
          result = '外部凭证未匹配到工具输出，需核对。' + result
        }
      }
      if (
        plan.access === 'write' &&
        !risk &&
        ((status === 'succeeded' && !evidence.length && output.noEffect !== true) ||
          (status === 'failed' && output.noEffect !== true))
      ) {
        status = 'waiting_hitl'
        uncertain = 1
        result = '需核对外部操作，缺少可核验凭证或副作用未知。' + result
      }
    } catch (e) {
      error = e.message
      if (job) {
        status = 'waiting_hitl'
        uncertain = 1
      }
    } finally {
      active.delete(t.id)
      if (guardFile)
        for (const file of [guardFile, guardFile + '.used', guardFile + '.receipts'])
          fs.rmSync(file, { force: true })
    }
    const end = Date.now()
    // An explicit failure goes back to the queue with a growing delay, up to the retry limit.
    const again = status === 'failed' && !uncertain && t.attempts + 1 <= c.executeRetries
    const retryAt = again ? end + 60000 * 4 ** t.attempts : null
    let next = status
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
      next = status === 'cancelled' || !again ? status : t.status === 'approved' ? 'approved' : 'pending'
      exec(
        'UPDATE tasks SET status=?,result=?,error=?,updated_at=?,finished_at=?,session_id=?,session_agent=?,uncertain=?,retry_at=? WHERE id=?',
        next,
        result,
        error ?? (next !== status ? result : null),
        end,
        ['waiting_hitl', 'pending', 'approved'].includes(next) ? null : end,
        session,
        plan.agentId,
        uncertain,
        next === status ? null : retryAt,
        t.id,
      )
      if (plan.access === 'write' && status === 'succeeded')
        exec(
          "INSERT INTO effect_reviews VALUES(?,?,'proof',?,?,?)",
          ulid(),
          c.id,
          id,
          evidence.length ? 1 : 0,
          end,
        )
      if (risk || evidence.length)
        exec(
          'INSERT OR REPLACE INTO task_checks VALUES(?,?,NULL,?)',
          t.id,
          risk ? JSON.stringify({ ...risk, version: end }) : null,
          JSON.stringify(evidence),
        )
      ctx.items.result(t.id, next, result || error)
      if (next !== status) audit('retry_scheduled', 'task', t.id, { attempt: t.attempts + 1, retryAt })
    })
    return { id: t.id, status, logId: id, ...(next !== status ? { retryAt } : {}) }
  }
  // Runnable now: pending or approved, and not waiting for a scheduled retry.
  const RUNNABLE =
    "FROM tasks WHERE loop_id=? AND status IN ('approved','pending') AND (retry_at IS NULL OR retry_at<=?)"
  const PER_RUN = 10
  flow.ready.execute = (c) => one('SELECT 1 ' + RUNNABLE + ' LIMIT 1', c.id, Date.now())
  flow.nextExecutor = (c) => {
    const t = one(
      'SELECT task_type ' + RUNNABLE + " ORDER BY status='approved' DESC,rowid LIMIT 1",
      c.id,
      Date.now(),
    )
    return route(c, t).agentId
  }
  const trusted = new Map()
  function checkTrust(c, agentId) {
    if (c.trustExecutor) return
    if (!trusted.has(agentId)) {
      const profile = agents.command({ action: 'get', id: agentId })
      trusted.set(
        agentId,
        profile.type !== 'custom' &&
          !profile.args.length &&
          require('./agents')
            .detect()
            .some((p) => p.command === profile.command && p.type === profile.type),
      )
    }
    if (!trusted.get(agentId)) throw Error('自定义执行程序或附加参数需显式信任')
  }
  // A queue: approved first, then oldest. A run takes a bounded slice so other stages get turns.
  flow.handlers.execute = async (c) => {
    trusted.clear()
    const rows = query(
      'SELECT id ' + RUNNABLE + " ORDER BY status='approved' DESC,rowid LIMIT ?",
      c.id,
      Date.now(),
      PER_RUN,
    )
    if (!rows.length) return { skipped: true }
    const results = []
    for (const row of rows) {
      if (ctx.stopping() || (c.enabled && !flow.get(c.id).enabled)) break
      const t = task(row.id)
      if (!['approved', 'pending'].includes(t.status)) continue
      const plan = route(c, t)
      if (!agents.available(plan.agentId)) {
        if (results.length) break
        throw Error('执行 Agent 已达并发上限')
      }
      checkTrust(c, plan.agentId)
      const result = await execute(c, t, plan)
      if (result) results.push(result)
    }
    return { results }
  }
}
