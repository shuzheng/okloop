'use strict'
const { ulid } = require('../shared/model')
const { nextAt, validate } = require('./schedule')

function scheduler(sql, agents, now = Date.now, hooks = {}) {
  const active = new Map()
  let timer,
    stopping = false
  const rounds = new Map()
  const unpack = (row) => {
    const config = JSON.parse(row.config)
    return { ...config, collectRound: config.collectRound === true, id: row.id, nextAt: row.next_at }
  }
  function atomic(fn) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      fn()
      sql.exec('COMMIT')
    } catch (e) {
      sql.exec('ROLLBACK')
      throw e
    }
  }
  function job(id) {
    const row = sql.prepare('SELECT * FROM jobs WHERE id=?').get(id)
    if (!row) throw Error('定时任务不存在')
    return unpack(row)
  }
  function result(id) {
    const row = sql.prepare('SELECT body,retry_at FROM job_runs WHERE id=?').get(id)
    if (!row) throw Error('运行不存在')
    return { ...JSON.parse(row.body), retryAt: row.retry_at }
  }
  function save(run, retryAt = null) {
    sql
      .prepare(
        'INSERT INTO job_runs(id,job_id,status,retry_at,body) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,retry_at=excluded.retry_at,body=excluded.body',
      )
      .run(run.id, run.jobId, run.status, retryAt, JSON.stringify(run))
  }
  function finish(run, details) {
    const { status, output, stderr, error, exitCode } = details
    const endedAt = now()
    Object.assign(run, {
      status,
      output,
      stderr,
      error,
      exitCode,
      endedAt,
      durationMs: endedAt - run.startedAt,
    })
    const config = job(run.jobId)
    const retry = config.enabled && ['failed', 'timeout'].includes(status) && run.attempt <= config.retries
    save(run, retry ? endedAt + config.retryDelayMs : null)
    active.delete(run.id)
    for (const round of rounds.values()) {
      if (round.closing || (round.id !== run.roundId && round.results[run.jobId]?.awaiting !== run.id))
        continue
      round.results[run.jobId] = {
        id: run.id,
        status,
        retry: !!retry && round.id === run.roundId,
        carried: round.id !== run.roundId,
      }
      persist(round)
    }
    settleRound()
  }
  function start(config, trigger, dueAt = now(), previous, roundId = previous?.roundId) {
    const run = {
      id: ulid(),
      jobId: config.id,
      roundId,
      trigger,
      dueAt,
      startedAt: now(),
      attempt: (previous?.attempt || 0) + 1,
      previousId: previous?.id,
      status: 'running',
    }
    const busy = [...active.values()].some((task) => task.jobId === config.id)
    // Claim the deadline and record the attempt before starting external work.
    atomic(() => {
      if (previous) sql.prepare('UPDATE job_runs SET retry_at=NULL WHERE id=?').run(previous.id)
      if (trigger === 'timer')
        sql
          .prepare('UPDATE jobs SET next_at=? WHERE id=?')
          .run(nextAt(config, run.startedAt, dueAt), config.id)
      save(run)
    })
    if ((busy && config.overlap === 'skip') || active.size >= 32) {
      finish(run, { status: 'skipped', error: busy ? '上一次运行尚未结束' : '调度并发已满' })
    } else {
      try {
        const task = agents.scheduled(config)
        if (task.agentRunId) {
          run.agentRunId = task.agentRunId
          save(run)
        }
        active.set(run.id, {
          id: run.id,
          jobId: config.id,
          cancel: task.cancel,
          done: task.done.then((details) => finish(run, details)),
        })
      } catch (e) {
        finish(run, { status: 'failed', error: e.message })
      }
    }
    return { ...run }
  }
  const jobs = () => sql.prepare('SELECT * FROM jobs').all().map(unpack)
  const inRound = (config) => config.enabled && config.collectRound
  function enabledSource(id) {
    return (
      !id ||
      !!sql
        .prepare(
          "SELECT 1 FROM datasources WHERE id=? AND mode='pull' AND json_extract(config_json,'$.enabled')",
        )
        .get(id)
    )
  }
  function persist(r) {
    sql
      .prepare(
        'INSERT INTO collection_rounds VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET results=excluded.results,ended=excluded.ended',
      )
      .run(r.id, r.started, r.deadline, r.ended || null, JSON.stringify(r.members), JSON.stringify(r.results))
  }
  function openRound(members, deadline) {
    const r = {
      id: ulid(),
      started: now(),
      deadline,
      members: members.map((j) => ({ id: j.id, source: j.sourceId || null })),
      results: {},
      starting: true,
    }
    persist(r)
    rounds.set(r.id, r)
    return r
  }
  function settleRound() {
    for (const r of rounds.values()) {
      if (stopping || r.closing || r.starting) continue
      const pending = r.members.filter((m) => {
        const last = r.results[m.id]
        return (
          !last ||
          last.awaiting ||
          (last.retry &&
            (sql.prepare('SELECT retry_at FROM job_runs WHERE id=?').get(last.id)?.retry_at ||
              [...active.values()].some((t) => t.jobId === m.id)))
        )
      })
      if (pending.length && now() < r.deadline) continue
      for (const m of pending) r.results[m.id] = { ...r.results[m.id], late: true }
      r.closing = true
      const ids = r.members.some((m) => !m.source)
        ? null
        : r.members.filter((m) => !r.results[m.id]?.late).map((m) => m.source)
      Promise.resolve()
        .then(() => hooks.roundClosed?.(ids))
        .then((pulls) => {
          r.results.pulls = pulls
        })
        .catch((e) => {
          r.results.error = e.message
          hooks.onError?.(e)
        })
        .finally(() => {
          r.ended = now()
          persist(r)
          rounds.delete(r.id)
          hooks.wake?.()
        })
    }
  }
  function alignRound() {
    const groups = new Map()
    for (const config of jobs().filter((job) => inRound(job) && !job.cron && job.nextAt)) {
      const list = groups.get(config.intervalMs) || []
      list.push(config)
      groups.set(config.intervalMs, list)
    }
    for (const list of groups.values()) {
      const due = Math.min(...list.map((job) => job.nextAt))
      for (const job of list)
        if (job.nextAt !== due) sql.prepare('UPDATE jobs SET next_at=? WHERE id=?').run(due, job.id)
    }
  }
  function tick() {
    if (stopping) return
    const current = now()
    settleRound()
    for (const row of sql
      .prepare('SELECT job_id,retry_at,body FROM job_runs WHERE retry_at<=?')
      .all(current)) {
      const c = job(row.job_id)
      if (!enabledSource(c.sourceId)) {
        sql.prepare('UPDATE job_runs SET retry_at=NULL WHERE job_id=?').run(c.id)
        continue
      }
      const prior = JSON.parse(row.body)
      const r = inRound(c) && !rounds.has(prior.roundId) ? openRound([c], current + c.timeoutMs) : null
      start(c, 'retry', row.retry_at, prior, r?.id || prior.roundId)
      if (r) r.starting = false
    }
    const due = sql.prepare('SELECT * FROM jobs WHERE next_at<=?').all(current).map(unpack)
    const groups = new Map()
    for (const c of due) {
      if (!inRound(c)) {
        start(c, 'timer', c.nextAt)
        continue
      }
      const group = c.cron ? 'cron:' + c.nextAt : 'interval:' + c.intervalMs
      if (!groups.has(group)) groups.set(group, [])
    }
    if (groups.size) {
      for (const c of jobs().filter(inRound)) {
        const key = c.cron ? 'cron:' + c.nextAt : 'interval:' + c.intervalMs
        groups.get(key)?.push(c)
      }
      for (const group of groups.values()) {
        const anchor = Math.min(...group.map((j) => j.nextAt))
        const deadline = nextAt(group[0], current, anchor)
        const members = group.filter((j) => enabledSource(j.sourceId))
        const r = members.length ? openRound(members, deadline) : null
        try {
          for (const c of group) {
            const prior = [...active.values()].find((t) => t.jobId === c.id)
            if (!members.includes(c) || prior) {
              if (prior && members.includes(c)) {
                r.results[c.id] = { awaiting: prior.id }
                persist(r)
              }
              sql.prepare('UPDATE jobs SET next_at=? WHERE id=?').run(deadline, c.id)
              continue
            }
            start(c, 'timer', anchor, null, r.id)
          }
        } finally {
          if (r) r.starting = false
        }
      }
    }
    settleRound()
  }
  function begin(onError) {
    if (timer) return
    hooks.onError = onError
    alignRound()
    for (const row of sql.prepare('SELECT * FROM collection_rounds WHERE ended IS NULL').all())
      rounds.set(row.id, {
        ...row,
        members: JSON.parse(row.members),
        results: JSON.parse(row.results),
        deadline: now(),
      })
    for (const { body } of sql.prepare("SELECT body FROM job_runs WHERE status='running'").all()) {
      const run = JSON.parse(body)
      finish(run, { status: 'interrupted', error: '服务异常退出，旧进程状态未知' })
    }
    timer = setInterval(() => {
      try {
        tick()
      } catch (e) {
        onError(e)
      }
    }, 250)
  }
  function command({ action, id, data, dry }) {
    if (stopping) throw Error('调度器已停止')
    if (dry && !['create', 'update', 'delete'].includes(action)) throw Error('此操作不支持预演')
    if (action === 'list') return sql.prepare('SELECT * FROM jobs ORDER BY rowid DESC').all().map(unpack)
    if (action === 'result') return result(id)
    if (action === 'cancel') {
      active.get(id)?.cancel()
      sql.prepare('UPDATE job_runs SET retry_at=NULL WHERE id=?').run(id)
      return result(id)
    }
    if (action === 'runs')
      return sql
        .prepare(
          "SELECT id,status,retry_at AS retryAt,json_extract(body,'$.startedAt') AS startedAt,json_extract(body,'$.trigger') AS 'trigger',json_extract(body,'$.durationMs') AS durationMs FROM job_runs WHERE job_id=? ORDER BY rowid DESC LIMIT 50",
        )
        .all(id)
    const old = action === 'create' ? null : job(id)
    if (action === 'get') return old
    if (action === 'run') {
      const r = inRound(old) ? openRound([old], now() + old.timeoutMs) : null
      const run = start(old, 'manual', now(), null, r?.id)
      if (r) r.starting = false
      settleRound()
      return run
    }
    if (!['create', 'update', 'delete', 'enable', 'disable'].includes(action)) throw Error('未知定时任务操作')
    if (
      action !== 'disable' &&
      action !== 'enable' &&
      old &&
      [...active.values()].some((task) => task.jobId === id)
    )
      throw Error('任务正在运行，请先中断')
    const clear = () =>
      sql.prepare('UPDATE job_runs SET retry_at=NULL WHERE job_id=? AND retry_at IS NOT NULL').run(id)
    if (action === 'delete') {
      if (!dry) {
        atomic(() => {
          clear()
          sql.prepare('DELETE FROM jobs WHERE id=?').run(id)
        })
      }
      return { id }
    }
    const { id: oldId, nextAt: prior, ...fields } = old || {}
    const config =
      action === 'disable'
        ? { ...fields, enabled: false }
        : validate(action === 'enable' ? { enabled: true } : data, fields, agents.command)
    if (
      config.sourceId &&
      !sql.prepare("SELECT 1 FROM datasources WHERE id=? AND mode='pull'").get(config.sourceId)
    )
      throw Error('请绑定有效的 Pull 数据源')
    const key = oldId || ulid()
    const unchanged = prior && fields.intervalMs === config.intervalMs && fields.cron === config.cron
    const due = config.enabled ? (unchanged ? prior : nextAt(config, now())) : null
    if (!dry)
      atomic(() => {
        sql
          .prepare(
            'INSERT INTO jobs VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET agent_id=excluded.agent_id,config=excluded.config,next_at=excluded.next_at',
          )
          .run(key, config.agentId || null, JSON.stringify(config), due)
        if (old && action !== 'enable') clear()
      })
    if (!dry) alignRound()
    return dry ? { ...config, id: key, nextAt: due } : job(key)
  }
  async function close() {
    stopping = true
    clearInterval(timer)
    const tasks = [...active.values()]
    tasks.forEach((t) => t.cancel())
    await Promise.all(tasks.map((t) => t.done))
  }
  function roundOpen(ids) {
    return [...rounds.values()].some((r) =>
      r.members.some((m) => !ids || !m.source || ids.includes(m.source)),
    )
  }
  return { begin, tick, command, close, roundOpen }
}
module.exports = { scheduler }
