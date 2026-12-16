const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const { flow } = require('../scripts/core-fixture.cjs')
const { decode } = require('../src/server/runner')
test('same events, prompt comparison without mutations, metrics reconcile with persisted runs', async (t) => {
  const { call, sql, push, loop, skill } = await flow(
    t,
    `
 if(p.stage==='execute')reply({status:'succeeded',result:'done'})
 else reply({decisions:[{action:'CREATE',key:'task',eventIds:[p.events[0].id],content:'test',confirm:true,reason:'user'}]})`,
  )
  const summary = () => call('monitor.overview')
  assert.equal((await summary()).successRate, null)
  push('urgent fix', 1)
  push('other', 2)
  const ids = (await call('receiver.events')).map((r) => r.id)
  const snapshot = () =>
    JSON.stringify([
      sql.prepare('SELECT total_changes() n').get(),
      fs.readFileSync(skill.root + '/SKILL.md', 'utf8'),
      fs.readdirSync(skill.root + '/references'),
    ])
  const before = snapshot()
  const result = await call('monitor.compare', null, {
    ids,
    a: { prompt: '包含「urgent」 人工确认' },
    b: { prompt: '全部 沉淀「简短回复」' },
  })
  assert.equal(result.A.tasks.length, 1)
  assert.equal(result.A.executions.length, 0)
  assert.equal(result.B.executions.length, 2)
  assert.match(result.B.diff, /简短/)
  assert.equal(snapshot(), before)
  await call('flow.update', loop.id, { trustExecutor: true })
  const { taskId } = (await call('flow.analyze', loop.id)).decisions[0]
  await call('work.approve', taskId)
  await call('flow.execute', loop.id)
  const stats = await summary()
  assert.equal(stats.usage.runs, 2)
  assert.equal(stats.usage.tokens, null)
  assert.equal(stats.interventionRate, 100)
  assert.equal(stats.successRate, 100)
  assert.equal(stats.finished, 1)
  assert.equal(
    stats.trends.events.reduce((a, b) => a + b),
    2,
  )
  assert.equal(stats.loops[0].inputs[0].consumed, 1)
  const row = (await call('monitor.overview', null, { workbench: true })).loops[0]
  assert.deepEqual(
    row.charts.map((series) => series.reduce((a, b) => a + b, 0)),
    [2, 1, 1, 0],
  )
  assert.equal(row.rounds, 1)
  assert.equal(row.latest.succeeded.title, 'test')
  assert.ok(row.activity.some((a) => a.stage === 'execute'))
  assert.equal(
    decode('codex', '{"type":"turn.completed","usage":{"input_tokens":15,"output_tokens":2}}').tokens,
    17,
  )
  assert.equal(
    decode('claude', '{"usage":{"input_tokens":2,"cache_read_input_tokens":5,"output_tokens":3}}').tokens,
    10,
  )
})
test('automatic pull and three scheduled phases operate without an open browser', async (t) => {
  const { call, loop, home, source, core, sql } = await flow(
    t,
    `
 const e=p.events?.[0]
 if(p.stage==='analyze')reply({decisions:[{action:'CREATE',key:'auto',confirm:false,content:'test',eventIds:[e.id],reason:'sample'}]})
 else if(p.stage==='execute')reply({status:'succeeded',result:'automatic'})
 else reply({lessons:[]})
 `,
  )
  fs.writeFileSync(home + '/timer.jsonl', '{"text":"automatic event"}\n')
  await call('receiver.update', source.id, {
    mode: 'pull',
    root: home,
    pattern: 'timer.jsonl',
    intervalMs: 1000,
  })
  await call('flow.update', loop.id, {
    enabled: true,
    trustExecutor: true,
    analyzeMs: 1000,
    executeMs: 1000,
    evolveMs: 1000,
  })
  core.begin(assert.fail)
  const sleep = require('node:timers/promises').setTimeout
  for (let n = 0; n < 60; n++) {
    const rows = await call('flow.history', loop.id)
    if (rows.filter((r) => r.status === 'succeeded').length >= 3) break
    await sleep(150)
  }
  const stages = sql.prepare("SELECT stage FROM phase_runs WHERE status='succeeded' ORDER BY rowid").all()
  assert.deepEqual(
    stages.map((r) => r.stage),
    ['analyze', 'execute', 'evolve'],
  )
  assert.equal((await call('monitor.overview')).success, 1)
})
