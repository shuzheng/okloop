const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const exec = require('node:util').promisify(require('node:child_process').execFile)
const sleep = require('node:timers/promises').setTimeout

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-runtime-'))
  const cli = async (...args) => {
    const { stdout } = await exec(
      process.execPath,
      [path.resolve(__dirname, '../bin/okloop.js'), '--home', home, ...args],
      { timeout: 12000 },
    )
    return JSON.parse(stdout)
  }
  t.after(async () => {
    await cli('stop')
    fs.rmSync(home, { recursive: true, force: true })
  })
  return { home, cli }
}
test('concurrent starts, port conflict, restart, crash recovery and stop', async (t) => {
  const { home, cli } = fixture(t)
  const other = fixture(t)
  await cli('settings', 'update', '--json', '{"port":0}')
  const starts = await Promise.all([cli('start'), cli('start'), cli('start')])
  const a = starts[0]
  assert.ok(starts.every((row) => row.pid === a.pid))
  assert.equal((await cli('status')).running, true)
  const liveStatus = await cli('status')
  assert.equal(liveStatus.simulation, false)
  assert.ok(Array.isArray(liveStatus.data))
  assert.equal(typeof liveStatus.events, 'number')
  await assert.rejects(other.cli('start', '--port', String(a.port)), /EADDRINUSE/)
  const b = await cli('restart')
  assert.notEqual(b.pid, a.pid)
  assert.equal((await cli('status')).pid, b.pid)
  process.kill(b.pid, 'SIGKILL')
  await sleep(100)
  assert.equal((await cli('status')).running, false)
  const c = await cli('start')
  assert.notEqual(c.pid, b.pid)
  assert.equal((await cli('stop')).running, false)
  assert.equal((await cli('stop')).running, false)
  const log = fs.readFileSync(path.join(home, 'daemon.log'), 'utf8')
  assert.match(log, /stopped/)
  assert.ok(!log.includes(a.loginUrl.split('#')[1]))
})
test('login, origin checks, persistent settings and authentication rotation', async (t) => {
  const { home, cli } = fixture(t)
  const a = await cli('start', '--port', '0')
  const headers = { Authorization: 'Bearer ' + new URL(a.loginUrl).hash.slice(1) }
  for (const route of ['/workbench', '/api/state', '/api/live', '/api/settings', '/api/revision']) {
    assert.equal((await fetch(a.url + route)).status, 401)
  }
  assert.equal((await fetch(a.url + '/workbench', { headers })).status, 200)
  assert.equal((await fetch(a.url + '/api/stop', { method: 'POST', headers })).status, 401)
  const opts = {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: '{"theme":"light","port":0}',
  }
  assert.equal((await fetch(a.url + '/api/settings', opts)).status, 403)
  opts.headers.Origin = a.url
  assert.equal((await fetch(a.url + '/api/settings', opts)).status, 200)
  const b = await cli('restart')
  assert.equal((await fetch(b.url + '/api/state', { headers })).status, 200)
  fs.unlinkSync(path.join(home, 'auth.key'))
  const c = await cli('restart')
  assert.equal((await fetch(c.url + '/api/state', { headers })).status, 401)
  assert.equal((await cli('settings', 'get')).data.theme, 'light')
})
test('authenticated daemon shares agent jobs with headless clients', async (t) => {
  const { home, cli } = fixture(t)
  const { url } = await cli('start', '--port', '0')
  assert.equal((await fetch(url + '/api/agents', { method: 'POST' })).status, 401)
  const {
    data: { id },
  } = await cli(
    'agents',
    'create',
    '--json',
    JSON.stringify({
      name: 'node',
      command: process.execPath,
      cwd: home,
      args: ['-e', 'process.stdin.pipe(process.stdout)'],
    }),
  )
  const run = () => cli('agents', 'run', id, '--async', '--json', '{"prompt":"ping"}')
  assert.equal((await cli('agents', 'run', id, '--json', '{"prompt":"ping"}')).data.output, 'ping')
  await cli(
    'agents',
    'update',
    id,
    '--json',
    JSON.stringify({ args: ['-e', 'setInterval(()=>{},1000)'] }),
  )
  const job = await run()
  await cli('agents', 'cancel', job.data.id)
  await sleep(500)
  assert.equal((await cli('agents', 'result', job.data.id)).data.status, 'cancelled')
  const last = await run()
  await cli('restart', '--port', '0')
  assert.equal((await cli('agents', 'result', last.data.id)).data.status, 'cancelled')
  await assert.rejects(cli('agents', 'delete', id), /--yes/)
  await cli('agents', 'delete', id, '--yes')
})
test('daemon restores enabled jobs, protects API and shares CLI history', async (t) => {
  const { home, cli } = fixture(t)
  const { url } = await cli('start', '--port', '0')
  assert.equal((await fetch(url + '/api/jobs', { method: 'POST' })).status, 401)
  const job = (...args) => cli('jobs', ...args).then((r) => r.data)
  const { id } = await job(
    'create',
    '--json',
    JSON.stringify({ name: 'test', command: 'printf ok', cwd: home, intervalMs: 1000 }),
  )
  assert.equal((await job('run', id)).output, 'ok')
  await job('enable', id)
  await cli('restart', '--port', '0')
  let history = []
  for (let i = 0; i < 30; i++) {
    history = await job('runs', id)
    if (history.some((r) => r.trigger === 'timer' && r.status === 'succeeded')) break
    await sleep(100)
  }
  assert.ok(history.some((r) => r.trigger === 'timer' && r.status === 'succeeded'))
  await job('disable', id)
  assert.equal((await job('get', id)).nextAt, null)
  await job('delete', id, '--yes')
})

test('pruneHistory removes old and excess agent_runs and job_runs while keeping recent and running rows', (t) => {
  const { open, pruneHistory } = require('../src/server/store')
  const home = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'okprune-'))
  const db = open(home)
  t.after(() => {
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const now = 2000000000000
  const oldTs = now - 20 * 86400 * 1000
  const recentTs = now - 1000
  const insAgent = db.sql.prepare('INSERT INTO agent_runs VALUES(?,?,?,?,?)')
  insAgent.run('a_old', 'ag1', 's1', 'succeeded', JSON.stringify({ id: 'a_old', startedAt: oldTs }))
  insAgent.run('a_run', 'ag1', 's1', 'running', JSON.stringify({ id: 'a_run', startedAt: oldTs }))
  insAgent.run('a_new1', 'ag1', 's1', 'succeeded', JSON.stringify({ id: 'a_new1', startedAt: recentTs }))
  insAgent.run('a_new2', 'ag1', 's1', 'succeeded', JSON.stringify({ id: 'a_new2', startedAt: recentTs + 1 }))
  const insJob = db.sql.prepare('INSERT INTO job_runs VALUES(?,?,?,?,?)')
  insJob.run('j_old', 'job1', 'succeeded', null, JSON.stringify({ id: 'j_old', startedAt: oldTs }))
  insJob.run('j_retry', 'job1', 'failed', now + 5000, JSON.stringify({ id: 'j_retry', startedAt: oldTs }))
  insJob.run('j_new', 'job1', 'succeeded', null, JSON.stringify({ id: 'j_new', startedAt: recentTs }))

  const res = pruneHistory(db.sql, { maxAgeMs: 14 * 86400 * 1000, maxRows: 3, now })
  assert.equal(res.agentRuns, 1)
  assert.equal(res.jobRuns, 1)
  const keptAgents = db.sql.prepare('SELECT id FROM agent_runs ORDER BY id').all().map((r) => r.id)
  assert.deepEqual(keptAgents, ['a_new1', 'a_new2', 'a_run'])
  const keptJobs = db.sql.prepare('SELECT id FROM job_runs ORDER BY id').all().map((r) => r.id)
  assert.deepEqual(keptJobs, ['j_new', 'j_retry'])
})

test('orphan runtime exits cleanly when its home directory is deleted', async (t) => {
  const prev = process.env.OKLOOP_WATCH_MS
  process.env.OKLOOP_WATCH_MS = '80'
  t.after(() => {
    if (prev === undefined) delete process.env.OKLOOP_WATCH_MS
    else process.env.OKLOOP_WATCH_MS = prev
  })
  const { home, cli } = fixture(t)
  const info = await cli('start', '--port', '0')
  assert.equal(info.running, true)
  fs.rmSync(home, { recursive: true, force: true })
  let alive = true
  for (let i = 0; i < 40; i++) {
    try {
      process.kill(info.pid, 0)
    } catch {
      alive = false
      break
    }
    await sleep(100)
  }
  assert.equal(alive, false)
})
