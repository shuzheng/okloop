const test = require('node:test'),
  assert = require('node:assert/strict')
const { flow } = require('../scripts/core-fixture.cjs')
test('independent cursors, agent failure, evidence, create/update/cancel and dedup', async (t) => {
  const { call, push, loop, create, config, sql } = await flow(
    t,
    `
 if(!p.skill.instructions.includes('demo')||p.rules==='fail')process.exit(1)
 const e=p.events[0]
 reply({decisions:[{action:e.content.split(' ')[0],key:'ticket',reason:'sample',eventIds:[e.id],content:e.content,confirm:false}]})
 `,
  )
  const other = await create('flow', { ...config, analyzePrompt: 'fail' })
  push('CREATE 提出问题', 1)
  push('UPDATE 补充细节', 2)
  push('CANCEL 问题已解决', 3)
  const run = () => call('flow.analyze', loop.id)
  const task = () => sql.prepare('SELECT * FROM tasks WHERE loop_id=?').get(loop.id)
  await run()
  assert.equal(task().status, 'pending')
  await assert.rejects(call('flow.analyze', other.id))
  assert.equal((await call('flow.cursors', other.id))[0].seq, 0)
  await run()
  assert.match(task().content, /补充/)
  await run()
  assert.equal(task().status, 'cancelled')
  assert.equal(sql.prepare('SELECT count(*) n FROM task_events').get().n, 3)
  assert.equal((await run()).skipped, true)
  await call('flow.update', other.id, { analyzePrompt: 'retry' })
  await call('flow.analyze', other.id)
  assert.equal((await call('flow.cursors', other.id))[0].seq, 1)
  push('CREATE duplicate', 4)
  await run()
  assert.equal(sql.prepare('SELECT count(*) n FROM tasks').get().n, 2)
})
