'use strict'
const { ulid } = require('../shared/model')
function core(sql, agents, hooks = {}) {
  const query = (statement, ...args) => sql.prepare(statement).all(...args)
  const one = (statement, ...args) => sql.prepare(statement).get(...args)
  const exec = (statement, ...args) => sql.prepare(statement).run(...args)
  function atomic(fn) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      const r = fn()
      sql.exec('COMMIT')
      return r
    } catch (e) {
      sql.exec('ROLLBACK')
      throw e
    }
  }
  function audit(action, target, id, detail = {}) {
    exec(
      'INSERT INTO audit_log VALUES(?,?,?,?,?,?)',
      ulid(),
      action,
      target,
      id,
      JSON.stringify(detail),
      Date.now(),
    )
  }
  const context = { sql, agents, query, one, exec, atomic, audit, ulid }
  const handlers = {}
  const timers = []
  const active = new Set()
  let stopped = false
  function register(name, fn) {
    handlers[name] = fn
  }
  function every(fn) {
    timers.push(fn)
  }
  function track(fn) {
    if (stopped) throw Error('服务停止中')
    const p = Promise.resolve().then(fn)
    active.add(p)
    p.finally(() => active.delete(p)).catch(() => {})
    return p
  }
  Object.assign(context, {
    register,
    every,
    track,
    stopping: () => stopped,
    collectRoundOpen: hooks.collectRoundOpen,
  })
  require('./receiver')(context)
  require('./personal')(context)
  require('./items')(context)
  require('./flow')(context)
  require('./work')(context)
  require('./evolution')(context)
  require('./monitor')(context)
  context.command = command
  require('./reports')(context)
  let timer
  function begin(log) {
    context.flow.start(log)
    timer = setInterval(() => {
      for (const fn of timers)
        try {
          fn()
        } catch (e) {
          log(e)
        }
    }, 1000)
  }
  function command({ action, id, data = {} }) {
    if (!Object.hasOwn(handlers, action) || !data || typeof data !== 'object' || Array.isArray(data))
      throw Error('未知操作或参数无效')
    return track(() => handlers[action](id, data))
  }
  return {
    command,
    wake: context.flow.wakeAll,
    afterCollectRound(ids) {
      return track(async () => {
        const results = {}
        const sources = await handlers['receiver.list']()
        for (const source of sources)
          if (source.enabled && source.mode === 'pull' && (!ids || ids.includes(source.id))) {
            try {
              results[source.id] = await handlers['receiver.pull'](source.id)
            } catch (e) {
              results[source.id] = { error: e.message }
            }
          }
        return results
      })
    },
    begin,
    push: context.push,
    authorize: context.authorize,
    stop() {
      stopped = true
      clearInterval(timer)
    },
    drain: () => Promise.allSettled([...active]),
  }
}
module.exports = { core }
