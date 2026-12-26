const test = require('node:test')
const assert = require('node:assert/strict')
const { nextAt, validate } = require('../src/server/schedule')
test('fixed intervals retain phase, cron supports ranges, lists, steps and calendar boundaries', () => {
  const time = (s) => new Date(s).getTime()
  assert.equal(nextAt({ intervalMs: 1000 }, 4732, 200), 5200)
  const next = (cron, from) => nextAt({ cron }, time(from))
  assert.equal(next('*/15 8,10 * * 1-5', '2026-12-18T10:45:00'), time('2026-12-21T08:00:00'))
  assert.equal(next('0 0 29 2 *', '2026-12-18T10:45:00'), time('2028-02-29T00:00:00'))
  assert.equal(next('0 0 1 * 7', '2026-12-18T10:45:00'), time('2026-12-20T00:00:00'))
  for (const cron of ['0 0 31 2 *', '*/00 * * * *', '60 * * * *', 'bad'])
    assert.throws(() => nextAt({ cron }, Date.now()))
  const data = { name: 'test', command: 'true' }
  assert.equal(validate(data).enabled, false)
  for (const bad of [
    { retries: -1 },
    { intervalMs: 99 },
    { enabled: 'true' },
    { kind: 'agent' },
    { extra: 1 },
  ])
    assert.throws(() => validate({ ...data, ...bad }))
})
const fs = require('node:fs')
const { scheduler } = require('../src/server/scheduler')
const { runner } = require('../src/server/runner')
const { open } = require('../src/server/store')
const sleep = require('node:timers/promises').setTimeout

function fixture(t) {
  const home = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'okjob-'))
  const db = open(home)
  const agents = runner(db.sql)
  let time = 100000
  let service = scheduler(db.sql, agents, () => time)
  t.after(async () => {
    await service.close()
    await agents.close()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const cmd = (action, id, data) => service.command({ action, id, data })
  const create = (data) =>
    cmd('create', undefined, {
      name: 'demo',
      command: 'printf hello',
      cwd: home,
      intervalMs: 1000,
      ...data,
    }).id
  async function wait(id) {
    for (let i = 0; i < 200; i++) {
      const run = cmd('result', id)
      if (run.status !== 'running') return run
      await sleep(20)
    }
    assert.fail('timeout')
  }
  return {
    cmd,
    create,
    wait,
    agents,
    tick: (ms) => {
      time += ms
      service.tick()
    },
    roundOpen: () => service.roundOpen(),
    sql: db.sql,
    restart: async () => {
      await service.close()
      service = scheduler(db.sql, agents, () => time)
    },
  }
}
test('manual while paused, overlap skip, cancel, parallel and timeout', async (t) => {
  const { cmd, create, wait, tick } = fixture(t)
  const id = create({})
  tick(2000)
  assert.deepEqual(cmd('runs', id), [])
  assert.equal((await wait(cmd('run', id).id)).output, 'hello')
  cmd('update', id, { command: 'sleep 5', timeoutMs: 100 })
  const r = cmd('run', id)
  assert.equal(cmd('run', id).status, 'skipped')
  cmd('cancel', r.id)
  assert.equal((await wait(r.id)).status, 'cancelled')
  cmd('update', id, { overlap: 'parallel' })
  const jobs = [cmd('run', id), cmd('run', id)]
  for (const j of jobs) assert.equal((await wait(j.id)).status, 'timeout')
  cmd('delete', id)
  assert.equal(cmd('runs', id).length, 5)
})
test('durable deadlines, missed intervals coalesce, delayed retry survives restart and pause clears it', async (t) => {
  const { cmd, create, wait, tick, restart } = fixture(t)
  const id = create({
    enabled: true,
    intervalMs: 10000,
    command: 'echo problem >&2; exit 2',
    retries: 2,
    retryDelayMs: 1000,
  })
  tick(30500)
  const history = cmd('runs', id)
  assert.equal(history.length, 1)
  assert.equal(cmd('get', id).nextAt, 140000)
  const r = await wait(history[0].id)
  assert.equal(r.exitCode, 2)
  assert.match(r.stderr, /problem/)
  await restart()
  tick(1000)
  const second = await wait(cmd('runs', id)[0].id)
  assert.equal(second.attempt, 2)
  assert.equal(second.previousId, r.id)
  cmd('disable', id)
  tick(30000)
  assert.equal(cmd('runs', id).length, 2)
})
test('scheduled agent uses saved profile and records linked execution', async (t) => {
  const { cmd, agents, create, tick, wait } = fixture(t)
  const { id: agentId } = agents.command({
    action: 'create',
    data: { name: 'echo', command: process.execPath, args: ['-e', 'process.stdin.pipe(process.stdout)'] },
  })
  const id = create({ kind: 'agent', agentId, prompt: 'scheduled', enabled: true })
  assert.throws(() => agents.command({ action: 'delete', id: agentId }))
  tick(1000)
  const r = await wait(cmd('runs', id)[0].id)
  assert.equal(r.output, 'scheduled')
  assert.equal(agents.command({ action: 'result', id: r.agentRunId }).output, r.output)
})
test('failed claim preserves the deadline and interrupted work is never replayed', async (t) => {
  const home = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'okclaim-'))
  const db = open(home)
  const { sql } = db
  const agents = runner(sql)
  let now = 1000
  const service = scheduler(sql, agents, () => now)
  t.after(async () => {
    await service.close()
    await agents.close()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const { id } = service.command({
    action: 'create',
    data: { name: 'demo', command: 'true', enabled: true, intervalMs: 1000 },
  })
  sql.exec("CREATE TRIGGER reject_attempt BEFORE INSERT ON job_runs BEGIN SELECT RAISE(ABORT,'fail'); END")
  now = 2000
  assert.throws(() => service.tick(), /fail/)
  assert.equal(service.command({ action: 'get', id }).nextAt, 2000)
  sql.exec('DROP TRIGGER reject_attempt')
  sql
    .prepare('INSERT INTO job_runs VALUES(?,?,?,NULL,?)')
    .run(
      'aborted',
      id,
      'running',
      JSON.stringify({ id: 'aborted', jobId: id, status: 'running', startedAt: 1500, attempt: 1 }),
    )
  service.begin(assert.fail)
  const record = service.command({ action: 'result', id: 'aborted' })
  assert.equal(record.status, 'interrupted')
  assert.equal(record.retryAt, null)
})

test('shell job output over 1 MiB tail-truncates and succeeds on exit 0', async (t) => {
  const { cmd, create, tick, wait } = fixture(t)
  const id = create({
    command: process.execPath + ` -e "process.stdout.write('A'.repeat(1200000) + 'TAIL_MARKER')"`,
    enabled: true,
  })
  tick(1000)
  const r = await wait(cmd('runs', id)[0].id)
  assert.equal(r.status, 'succeeded')
  assert.equal(r.exitCode, 0)
  assert.match(r.output, /^\[输出超过 1 MiB，已保留末尾内容\]\n/)
  assert.ok(r.output.endsWith('TAIL_MARKER'))
  assert.ok(r.output.length < 1100000)
})

test('collect round starts the same interval together and stays open until every job finishes', async (t) => {
  const { cmd, create, tick, wait, roundOpen, sql } = fixture(t)
  const first = create({ enabled: true, collectRound: true, command: 'sleep 0.2', intervalMs: 1000 })
  const second = create({ enabled: true, collectRound: true, command: 'sleep 0.4', intervalMs: 1000 })
  sql.prepare('UPDATE jobs SET next_at=? WHERE id=?').run(102000, second)
  tick(1000)
  assert.equal(cmd('runs', first).length, 1)
  assert.equal(cmd('runs', second).length, 1)
  assert.equal(roundOpen(), true)
  await wait(cmd('runs', first)[0].id)
  assert.equal(roundOpen(), true)
  await wait(cmd('runs', second)[0].id)
  for (let i = 0; i < 50 && roundOpen(); i++) await sleep(20)
  assert.equal(roundOpen(), false)
})

test('shell job that prints ok false is failed even when the exit code is 0', async (t) => {
  const { cmd, create, wait } = fixture(t)
  const id = create({
    command: process.execPath + ` -e "console.log(JSON.stringify({ok:false,error:'feed failed'}))"`,
  })
  const run = await wait(cmd('run', id).id)
  assert.equal(run.exitCode, 0)
  assert.equal(run.status, 'failed')
  assert.match(run.error, /feed failed/)
})

test('late job settles next round without double starting', async (t) => {
  const { cmd, create, tick, wait, roundOpen, sql } = fixture(t)
  const id = create({ enabled: true, collectRound: true, command: 'sleep 0.2', intervalMs: 1000 })
  tick(1000)
  tick(1000)
  assert.equal(cmd('runs', id).length, 1)
  await wait(cmd('runs', id)[0].id)
  await sleep(30)
  assert.equal(roundOpen(), false)
  const rows = sql.prepare('SELECT results FROM collection_rounds ORDER BY rowid').all()
  assert.equal(JSON.parse(rows[0].results)[id].late, true)
  assert.equal(JSON.parse(rows[1].results)[id].carried, true)
})
test('strict collection rejects partial success and malformed JSON', async (t) => {
  const { cmd, create, wait } = fixture(t)
  for (const output of ['oops', '{"ok":true,"nested":{"ok":false}}']) {
    const id = create({ validation: 'json', command: "echo '" + output + "'" })
    assert.equal((await wait(cmd('run', id).id)).status, 'failed')
  }
})
