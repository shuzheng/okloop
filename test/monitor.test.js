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
 else reply({decisions:[{action:'CREATE',key:'task',eventIds:p.events.map(e=>e.id),content:'test',confirm:true,reason:'user'}]})`,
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
  // Both events share one analysis window.
  assert.equal(stats.loops[0].inputs[0].consumed, 2)
  const row = (await call('monitor.overview', null, { workbench: true })).loops[0]
  assert.deepEqual(
    row.charts.map((series) => series.reduce((a, b) => a + b, 0)),
    [2, 2, 1, 0],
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

const sleep = require('node:timers/promises').setTimeout
async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (await check()) return
    await sleep(50)
  }
  assert.fail('Timed out waiting for automatic Loop work')
}

test('push, enable and approval wake a Loop without timers or idle runs', async (t) => {
  const { call, core, push, loop, sql } = await flow(t, `
    if (p.stage === 'analyze') reply({decisions: p.events.map(e => ({
      action:'CREATE', key:e.id, content:'review', confirm:true, eventIds:[e.id], reason:'sample'
    }))})
    else reply({status:'succeeded',result:'done'})
  `)
  core.begin(assert.fail)
  push('one', 1)
  push('two', 2)
  await new Promise(setImmediate)
  assert.deepEqual(await call('flow.history', loop.id), [])
  const cfg = await call('flow.update', loop.id, {enabled:true, trustExecutor:true, evolveAgent:''})
  assert.equal('analyzeMs' in cfg, false)
  const all = () => call('work.list', loop.id)
  await until(async () => (await all()).length === 2)
  const tasks = await all()
  assert.ok(tasks.every(t => t.status === 'waiting_hitl'))
  await call('work.approve', tasks[0].id)
  await until(async () => (await all()).some(t => t.status === 'succeeded'))
  push('three', 3)
  push('three', 3)
  await until(async () => (await all()).length === 3)
  await sleep(1100)
  assert.deepEqual(sql.prepare('SELECT stage FROM phase_runs ORDER BY rowid').all().map(r => r.stage),
    ['analyze','execute','analyze'])
})

test('startup ignores legacy intervals, failed analysis backs off without advancing', async (t) => {
  const { call, loop, sql, core, push } = await flow(t, "console.log('bad reply')")
  sql.prepare(`UPDATE flow_config SET config=json_set(config,'$.enabled',json('true'),'$.analyzeMs',0,'$.evolveAgent','')`).run()
  push('queued', 1)
  const errors = []
  core.begin(e => errors.push(e))
  await until(() => errors.length === 1)
  push('more', 2)
  await sleep(1100)
  assert.equal((await call('flow.history', loop.id)).length, 1)
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 0)
  assert.equal('analyzeMs' in (await call('flow.list'))[0], false)
})

test('manual round stays serial with automatic wake enabled', async (t) => {
  const { call, loop, core, push } = await flow(t, `
    if(p.stage==='analyze')reply({decisions:[{action:'IGNORE',eventIds:['E1'],reason:'sample'}]})
    else reply({lessons:[]})
  `)
  await call('flow.update',loop.id,{enabled:true})
  core.begin(assert.fail)
  push('manual',1)
  const result = await call('flow.round',loop.id)
  assert.deepEqual(result.map(r=>r.skipped),[false,true,false])
  await new Promise(setImmediate)
  assert.equal((await call('flow.history',loop.id)).length,3)
})

test('pause during analysis lets the current call finish and holds the rest until resume', async (t) => {
  const { call, loop, core, push } = await flow(t, `
    setTimeout(()=>reply({decisions:[{action:'IGNORE',eventIds:['E1'],reason:'sample'}]}), 250)
  `)
  await call('flow.update', loop.id, { enabled:true, evolveAgent:'' })
  core.begin(assert.fail)
  push('a', 1)
  const history = () => call('flow.history', loop.id)
  await until(async () => (await history())[0]?.status === 'running')
  push('b', 2)
  await call('flow.update', loop.id, { enabled:false })
  await until(async () => (await history())[0]?.status === 'succeeded')
  await sleep(150)
  assert.equal((await history()).length, 1)
  await call('flow.update', loop.id, { enabled:true })
  await until(async () => (await history()).filter(r=>r.status==='succeeded').length===2)
})
