'use strict'
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { DatabaseSync } = require('node:sqlite')
const { fork } = require('node:child_process')
const { setTimeout: sleep } = require('node:timers/promises')
const { open, pruneHistory } = require('./store')
const { serve } = require('./server')

const metadata = (home) => path.join(home, 'daemon.json')
const proof = (token, nonce) => crypto.createHmac('sha256', token).update(nonce).digest('hex')
const secret = () => crypto.randomBytes(32).toString('hex')
// 登录令牌持久保存在 ~/.okloop/auth.key（0600），daemon 重启后浏览器登录不失效
function authKey(home) {
  const file = path.join(home, 'auth.key')
  try {
    const saved = fs.readFileSync(file, 'utf8').trim()
    if (/^[0-9a-f]{64}$/.test(saved)) return saved
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  const token = secret()
  const tmp = file + '.' + secret()
  fs.writeFileSync(tmp, token + '\n', { mode: 0o600, flag: 'wx' })
  fs.renameSync(tmp, file)
  return token
}
function log(home, event, details = {}) {
  const entry = { time: new Date().toISOString(), pid: process.pid, event, ...details }
  fs.appendFileSync(path.join(home, 'daemon.log'), JSON.stringify(entry) + '\n', { mode: 0o600 })
}

function recentLogs(home) {
  const file = path.join(home, 'daemon.log')
  if (!fs.existsSync(file)) return []
  const fd = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(fd).size
    const buf = Buffer.alloc(Math.min(16384, size))
    fs.readSync(fd, buf, 0, buf.length, size - buf.length)
    const lines = buf.toString().trim().split('\n')
    return lines
      .slice(-30)
      .reverse()
      .flatMap((line) => {
        try {
          return [JSON.parse(line)]
        } catch {
          return []
        }
      })
  } finally {
    fs.closeSync(fd)
  }
}

// SQLite releases both locks if the owning process dies, including SIGKILL.
function acquire(home, file, wait) {
  const db = new DatabaseSync(path.join(home, file))
  try {
    db.exec('PRAGMA busy_timeout=' + wait + '; BEGIN IMMEDIATE')
    return db
  } catch (e) {
    db.close()
    if (e.errcode === 5) throw Error('该数据目录已有服务或管理操作正在运行')
    throw e
  }
}

async function probe(home) {
  let info
  try {
    info = JSON.parse(fs.readFileSync(metadata(home), 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
  if (!Number.isInteger(info.port) || !info.token) throw Error('服务信息不完整')
  const url = 'http://127.0.0.1:' + info.port
  const nonce = secret()
  try {
    const response = await fetch(url + '/health/' + nonce, {
      redirect: 'error',
      signal: AbortSignal.timeout(1500),
    })
    if (response.ok && (await response.text()) === proof(info.token, nonce)) return { ...info, url }
  } catch {}
  return null
}
function describe(info, login = false) {
  if (!info) return { running: false }
  const { pid, url, port, startedAt, token } = info
  return {
    running: true,
    pid,
    url,
    port,
    startedAt,
    ...(login ? { loginUrl: url + '/#' + proof(token, 'browser') } : {}),
  }
}
async function call(info, route, method = 'GET', body) {
  const res = await fetch(info.url + route, {
    method,
    headers: {
      Authorization: 'Bearer ' + info.token,
      Origin: info.url,
      'Content-Type': 'application/json',
    },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(route === '/api/core' ? 3650000 : 3000),
  })
  const result = await res.json()
  if (!res.ok) throw Error(result.error || '服务请求失败')
  return result
}

async function host(home, port) {
  const lock = acquire(home, 'instance.lock', 0)
  const store = open(home)
  const agents = require('./runner').runner(store.sql)
  let core
  const jobs = require('./scheduler').scheduler(store.sql, agents, Date.now, {
    roundClosed: ids => core?.afterCollectRound(ids),
    wake:()=>core.wake(),
  })
  core = require('./core').core(store.sql, agents, { collectRoundOpen: ids => jobs.roundOpen(ids) })
  const token = authKey(home)
  let stopping = false
  let watchTimer, pruneTimer
  function shutdown() {
    if (stopping) return
    stopping = true
    clearInterval(watchTimer)
    clearInterval(pruneTimer)
    core.stop()
    const drained = jobs.close()
    server.close(async () => {
      await drained
      await agents.close()
      await core.drain()
      try {
        fs.rmSync(metadata(home), { force: true })
      } catch {}
      store.close()
      try {
        log(home, 'stopped')
      } catch {}
      lock.close()
    })
    server.closeAllConnections()
  }
  const server = serve(store, {
    agents,
    core,
    jobs,
    logs: () => recentLogs(home),
    token,
    sign: (nonce) => proof(token, nonce),
    shutdown,
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', resolve)
  })
  try {
    agents.command({ action: 'discover' })
    const info = {
      port: server.address().port,
      pid: process.pid,
      startedAt: new Date().toISOString(),
      token,
    }
    const tmp = metadata(home) + '.' + secret()
    fs.writeFileSync(tmp, JSON.stringify(info), { mode: 0o600, flag: 'wx' })
    fs.renameSync(tmp, metadata(home))
    try {
      pruneHistory(store.sql)
    } catch (e) {
      log(home, 'prune error', { message: e.message })
    }
    pruneTimer = setInterval(() => {
      try {
        pruneHistory(store.sql)
      } catch (e) {
        log(home, 'prune error', { message: e.message })
      }
    }, 3600000)
    pruneTimer.unref()
    const watchMs = Math.max(50, Number(process.env.OKLOOP_WATCH_MS) || 5000)
    watchTimer = setInterval(() => {
      if (
        !fs.existsSync(home) ||
        !fs.existsSync(path.join(home, 'instance.lock')) ||
        !fs.existsSync(metadata(home))
      ) {
        shutdown()
      }
    }, watchMs)
    watchTimer.unref()
    core.begin((e) => log(home, 'core error', { message: e.message }))
    jobs.begin((e) => log(home, 'scheduler error', { message: e.message }))
    log(home, 'started', { port: info.port })
    process.once('SIGTERM', shutdown)
    process.once('SIGINT', shutdown)
    return describe({ ...info, url: 'http://127.0.0.1:' + info.port }, true)
  } catch (e) {
    shutdown()
    throw e
  }
}
function launch(home, port) {
  return new Promise((resolve, reject) => {
    const child = fork(__filename, [home, String(port)], {
      detached: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      execArgv: [],
    })
    const timeout = setTimeout(() => {
      child.kill()
      reject(Error('启动超时'))
    }, 10000)
    child.once('exit', (code) => {
      clearTimeout(timeout)
      reject(Error('服务启动失败 ' + code))
    })
    child.once('error', (e) => {
      clearTimeout(timeout)
      reject(e)
    })
    child.once('message', (msg) => {
      clearTimeout(timeout)
      child.unref()
      if (msg.error) reject(Error(msg.error))
      else resolve(msg)
    })
  })
}
async function control(home, cmd, port, foreground) {
  const guard = acquire(home, 'control.lock', 15000)
  try {
    const info = await probe(home)
    if (cmd === 'status') return describe(info)
    if (cmd === 'live') {
      if (!info || (port !== undefined && port !== info.port)) throw Error('本目录没有对应的运行实例')
      return call(info, '/api/live')
    }
    if (cmd === 'start' && info) {
      if (port && port !== info.port) throw Error('服务已运行，更换端口请用 restart')
      return describe(info, true)
    }
    if (info) {
      await call(info, '/api/stop', 'POST')
      for (let n = 0; n < 100 && fs.existsSync(metadata(home)); n++) await sleep(40)
      if (fs.existsSync(metadata(home))) throw Error('停止超时')
    }
    if (cmd === 'stop') return describe(null)
    const store = open(home)
    const selected = port ?? store.settings().port
    store.close()
    return await (foreground ? host(home, selected) : launch(home, selected))
  } finally {
    guard.close()
  }
}
async function serviceCall(home, resource) {
  const info = await probe(home)
  if (!info) throw Error('请先运行 okloop start')
  return (request) => call(info, '/api/' + resource, 'POST', JSON.stringify(request))
}
module.exports = { control, recentLogs, serviceCall }

if (require.main === module) {
  const [, , home, port] = process.argv
  host(home, Number(port))
    .then((info) => {
      process.send(info, () => process.disconnect())
    })
    .catch((e) => {
      log(home, 'startup_failed', { error: e.message })
      process.send({ error: e.message }, () => process.exit(1))
    })
}
