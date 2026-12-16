const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const { flow } = require('../scripts/core-fixture.cjs')
const { decode } = require('../lib/runner')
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
  assert.equal(
    decode('codex', '{"type":"turn.completed","usage":{"input_tokens":15,"output_tokens":2}}').tokens,
    17,
  )
  assert.equal(
    decode('claude', '{"usage":{"input_tokens":2,"cache_read_input_tokens":5,"output_tokens":3}}').tokens,
    10,
  )
})
