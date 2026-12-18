'use strict'
// Pure simulation. No access to the store, Agent tools, network or filesystem.
function simulate(version, events, validate, redact) {
  if (typeof version?.prompt !== 'string' || !version.prompt.trim()) throw Error('请填写两版提示词')
  const prompt = version.prompt
  const include = /包含[「“"]([^」”"]+)[」”"]/.exec(prompt)?.[1]
  const exclude = /排除[「“"]([^」”"]+)[」”"]/.exec(prompt)?.[1]
  const decisions =
    version.decisions ||
    events.map((e) => {
      const matched =
        (!include || e.content.includes(include)) && (!exclude || !e.content.includes(exclude))
      const action = matched ? 'CREATE' : 'IGNORE'
      return {
        action,
        key: e.id,
        eventIds: [e.id],
        content: e.content,
        confirm: /人工确认|需审批/.test(prompt),
        reason: matched ? '符合当前筛选' : '未命中或已排除',
      }
    })
  validate(decisions, events)
  const tasks = new Map(),
    executions = []
  for (const d of decisions) {
    if (d.action === 'IGNORE') continue
    const state = d.action === 'CANCEL' ? 'cancelled' : d.confirm ? 'waiting_hitl' : 'pending'
    tasks.set(d.key, { key: d.key, status: state, content: d.content })
  }
  for (const t of tasks.values())
    if (t.status === 'pending') executions.push({ key: t.key, status: 'simulated', toolCalls: 0 })
  const rule = version.experience || /沉淀[「“"]([^」”"]+)[」”"]/.exec(prompt)?.[1]
  return {
    prompt,
    decisions,
    tasks: [...tasks.values()],
    executions,
    diff: rule && executions.length ? '+ ' + redact(rule) : '',
    mode: version.decisions ? 'replay' : 'rules',
  }
}
module.exports = function (ctx) {
  const { query, one, register, flow, redact } = ctx
  const count = (sql, ...args) => one('SELECT count(*) n FROM ' + sql, ...args).n
  const rate = (n, total) => (total ? Math.round((1000 * n) / total) / 10 : null)
  register('monitor.compare', (_, d) => {
    if (
      !Array.isArray(d.ids) ||
      !d.ids.length ||
      d.ids.length > 100 ||
      new Set(d.ids).size !== d.ids.length
    )
      throw Error('选择 1 至 100 条不同事件')
    const events = d.ids.map((id) =>
      one('SELECT id,title,substr(content,1,2000) content FROM events WHERE id=?', id),
    )
    if (events.some((e) => !e)) throw Error('事件不存在')
    return {
      simulation: true,
      events,
      A: simulate(d.a, events, flow.validate, redact),
      B: simulate(d.b, events, flow.validate, redact),
    }
  })
  register('monitor.errors', () =>
    query(`SELECT * FROM (
  SELECT id,'receiver' kind,at,detail FROM intake_errors
  UNION ALL SELECT id,'agent',json_extract(body,'$.startedAt'),json_extract(body,'$.error') FROM agent_runs WHERE status IN ('failed','timeout','interrupted')
  UNION ALL SELECT id,'scheduler',json_extract(body,'$.startedAt'),json_extract(body,'$.error') FROM job_runs WHERE status IN ('failed','timeout','interrupted')
  UNION ALL SELECT id,stage,started,detail FROM phase_runs WHERE status IN ('failed','interrupted')
  UNION ALL SELECT id,'execution',started_at,coalesce(error,result) FROM task_logs WHERE error IS NOT NULL OR status='failed'
  UNION ALL SELECT id,'git',created,json_extract(detail,'$.gitError') FROM patches WHERE json_extract(detail,'$.gitError') IS NOT NULL OR status='writing'
 ) ORDER BY at DESC LIMIT 100`),
  )
  register('monitor.overview', (_, options) => {
    const now = Date.now(),
      hour = 3600000,
      start = Math.floor(now / hour) * hour - 23 * hour
    function trend(table, col, condition = '1') {
      const data = Array(24).fill(0)
      for (const r of query(
        'SELECT CAST((' +
          col +
          '-?)/3600000 AS INTEGER) bucket,count(*) n FROM ' +
          table +
          ' WHERE ' +
          col +
          '>=? AND ' +
          condition +
          ' GROUP BY bucket',
        start,
        start,
      ))
        if (r.bucket < 24) data[r.bucket] = r.n
      return data
    }
    const success = count("task_logs WHERE status='succeeded'"),
      finished = count("task_logs WHERE status IN ('succeeded','failed')")
    const tasks = count('tasks'),
      intervened = one(
        "SELECT count(DISTINCT target_id) n FROM audit_log WHERE target_type='task' AND action!='interrupted'",
      ).n
    const usage = one(
      "SELECT count(*) runs,round(avg(json_extract(body,'$.durationMs'))) avgMs,sum(json_extract(body,'$.tokens')) tokens,count(json_extract(body,'$.tokens')) samples FROM agent_runs WHERE status!='running'",
    )
    const sources = query(
      "SELECT d.id,d.name,d.mode,d.config_json,(SELECT count(*) FROM events e WHERE e.datasource_id=d.id) total FROM datasources d ORDER BY json_extract(config_json,'$.order')",
    ).map(({ config_json, ...s }) => ({
      ...s,
      icon: JSON.parse(config_json).icon,
      enabled: JSON.parse(config_json).enabled,
    }))
    // Only the workbench needs per-Loop activity, titles and time series.
    function rowData(c, skill) {
      const series = (statement, ...args) => {
        const values = Array(24).fill(0)
        for (const { bucket, n } of query(statement, start, ...args, start)) {
          if (bucket >= 0 && bucket < 24) values[bucket] = n
        }
        return values
      }
      const hourOf = (field) => 'CAST((' + field + '-?)/3600000 AS INTEGER)'
      const charts = [
        series(
          'SELECT ' +
            hourOf('e.ingested_at') +
            ' bucket,count(*) n FROM events e JOIN loop_datasources l ON l.datasource_id=e.datasource_id WHERE l.loop_id=? AND e.ingested_at>=? GROUP BY bucket',
          c.id,
        ),
        series(
          `SELECT ${hourOf('p.ended')} bucket,count(DISTINCT ev.value) n FROM phase_runs p,json_each(p.detail,'$.decisions') d,json_each(d.value,'$.eventIds') ev WHERE p.loop_id=? AND p.stage='analyze' AND p.status='succeeded' AND p.ended>=? GROUP BY bucket`,
          c.id,
        ),
        series(
          `SELECT ${hourOf('finished_at')} bucket,count(*) n FROM task_logs WHERE loop_id=? AND status='succeeded' AND finished_at>=? GROUP BY bucket`,
          c.id,
        ),
        series(
          `SELECT ${hourOf('a.created_at')} bucket,count(*) n FROM audit_log a JOIN patches p ON p.id=a.target_id,json_each(p.detail,'$.entries') entry WHERE p.skill_id=? AND a.action='applied' AND a.created_at>=? AND json_extract(entry.value,'$.forget') IS NULL GROUP BY bucket`,
          skill.id,
        ),
      ]
      const latest = {}
      for (const r of query(
        'SELECT status,substr(content,1,120) title,max(updated_at) updated FROM tasks WHERE loop_id=? GROUP BY status',
        c.id,
      ))
        latest[r.status] = r
      const activity = query(
        `SELECT p.id,p.stage,p.status,p.started at FROM phase_runs p WHERE loop_id=? AND status!='skipped' ORDER BY p.rowid DESC LIMIT 25`,
        c.id,
      )
      for (const sourceId of c.sourceIds) {
        activity.push(
          ...query(
            'SELECT id,datasource_id sourceId,substr(title,1,80) title,ingested_at at FROM events WHERE datasource_id=? ORDER BY rowid DESC LIMIT 20',
            sourceId,
          ),
        )
      }
      return {
        charts,
        latest,
        skillId: skill.id,
        learned: count("lessons WHERE skill_id=? AND state='applied'", skill.id),
        rounds: count("phase_runs WHERE loop_id=? AND stage='analyze' AND status='succeeded'", c.id),
        activity: activity.sort((a, b) => b.at - a.at).slice(0, 40),
      }
    }
    const loops = flow.list().map((c) => {
      const cursors = query(
        'SELECT x.datasource_id id,(SELECT count(*) FROM events e WHERE e.datasource_id=x.datasource_id AND e.rowid<=x.seq) consumed FROM loop_event_cursors x WHERE loop_id=?',
        c.id,
      )
      const inputs = sources
        .filter((s) => c.sourceIds.includes(s.id))
        .map((s) => ({ ...s, consumed: cursors.find((r) => r.id === s.id)?.consumed || 0 }))
      const statuses = query('SELECT status,count(*) n FROM tasks WHERE loop_id=? GROUP BY status', c.id)
      const stages = ['analyze', 'execute', 'evolve'].map((stage) => ({
        stage,
        ...one(
          'SELECT status,started,ended FROM phase_runs WHERE loop_id=? AND stage=? ORDER BY rowid DESC LIMIT 1',
          c.id,
          stage,
        ),
      }))
      const skill = ctx.personal.get(c.skillId)
      return {
        id: c.id,
        name: c.name,
        enabled: c.enabled,
        batch: c.batch,
        scheduled: c.enabled && stages.some(({ stage }) => c[stage + 'Ms'] > 0),
        skill: skill.name,
        ...(options.workbench === true ? rowData(c, skill) : {}),
        inputs,
        stages,
        statuses: Object.fromEntries(statuses.map((r) => [r.status, r.n])),
      }
    })
    return {
      now,
      start,
      events: count('events'),
      success,
      finished,
      successRate: rate(success, finished),
      tasks,
      intervened,
      interventionRate: rate(intervened, tasks),
      usage,
      sources,
      loops,
      evolution: {
        applied: count("patches WHERE status='applied'"),
        pending: count("patches WHERE status='pending'"),
        candidates: count("lessons WHERE state='candidate'"),
      },
      trends: {
        events: trend('events', 'ingested_at'),
        tasks: trend('tasks', 'created_at'),
        success: trend('task_logs', 'finished_at', "status='succeeded'"),
        evolution: trend('patches', 'created'),
      },
      recent: query(
        'SELECT p.stage,p.started,p.status,l.name FROM phase_runs p LEFT JOIN loops l ON p.loop_id=l.id ORDER BY p.rowid DESC LIMIT 10',
      ),
    }
  })
}
