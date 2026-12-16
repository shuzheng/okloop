'use strict'
const { ulid } = require('../shared/model')
const { nextAt, validate } = require('./schedule')

function scheduler(sql, agents, now = Date.now) {
  const active = new Map()
  let timer,
    stopping = false
  const unpack = (row) => ({ ...JSON.parse(row.config), id: row.id, nextAt: row.next_at })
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
    const retry =
      config.enabled && ['failed', 'timeout'].includes(status) && run.attempt <= config.retries
    save(run, retry ? endedAt + config.retryDelayMs : null)
    active.delete(run.id)
  }
  function start(config, trigger, dueAt = now(), previous) {
    const run = {
      id: ulid(),
      jobId: config.id,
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
  function tick() {
    if (stopping) return
    const current = now()
    for (const row of sql
      .prepare('SELECT id,job_id,retry_at,body FROM job_runs WHERE retry_at<=?')
      .all(current)) {
      start(job(row.job_id), 'retry', row.retry_at, JSON.parse(row.body))
    }
    for (const row of sql.prepare('SELECT * FROM jobs WHERE next_at<=?').all(current)) {
      const config = unpack(row)
      start(config, 'timer', row.next_at)
    }
  }
  function begin(onError) {
    if (timer) return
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
    if (action === 'run') return start(old, 'manual')
    if (!['create', 'update', 'delete', 'enable', 'disable'].includes(action))
      throw Error('未知定时任务操作')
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
    return { ...config, id: key, nextAt: due }
  }
  async function close() {
    stopping = true
    clearInterval(timer)
    const tasks = [...active.values()]
    tasks.forEach((t) => t.cancel())
    await Promise.all(tasks.map((t) => t.done))
  }
  return { begin, tick, command, close }
}
module.exports = { scheduler }
