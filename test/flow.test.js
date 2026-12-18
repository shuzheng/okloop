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
test('oversized batches drain without skipping input or losing evolution offsets', async (t) => {
  const { call, push, loop, sql } = await flow(
    t,
    `
 if(p.stage==='analyze')reply({decisions:[{action:'IGNORE',eventIds:p.events.map(e=>e.id),reason:'sample'}]})
 else reply({lessons:[]})
 `,
  )
  await call('flow.update', loop.id, { batch: 100 })
  for (let i = 0; i < 60; i++) push('long'.repeat(520), i)
  const first = await call('flow.analyze', loop.id)
  assert.ok(first.decisions[0].eventIds.length < 60)
  for (let i = 0; i < 5; i++) await call('flow.analyze', loop.id)
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 60)
  for (let i = 0; i < 6; i++) await call('flow.evolve', loop.id)
  assert.equal(sql.prepare('SELECT max(seq) n FROM evolution_offsets').get().n, 60)
})

test('first cannot silently change for existing cursors and applies only to new bindings', async (t) => {
  const { call, push, loop, create, core, source } = await flow(t, '')
  push('old', 1)
  const update = (data) => call('flow.update', loop.id, data)
  await assert.rejects(update({ first: 'now' }), /首次绑定/)
  assert.equal((await call('flow.list'))[0].first, 'all')
  const other = await create('receiver', { name: 'extra', mode: 'push', enabled: true })
  core.push(other.id, '{"id":"new"}', 'Bearer ' + other.token)
  await update({ first: 'now', sourceIds: [source.id, other.id] })
  await update({ first: 'now', name: 'renamed' })
  const cursors = await call('flow.cursors', loop.id)
  assert.equal(cursors.find((r) => r.datasource_id === source.id).seq, 0)
  assert.equal(cursors.find((r) => r.datasource_id === other.id).seq, 2)
  await update({ sourceIds: [source.id] })
  await assert.rejects(update({ first: 'all', sourceIds: [source.id, other.id] }), /首次绑定/)
})

test('CREATE against failed task rolls back all decisions and evidence in the batch', async (t) => {
  const { call, push, loop, sql } = await flow(
    t,
    `
    reply({decisions:p.events.map(e=>({action:'CREATE',key:e.content,reason:'test',content:e.content,confirm:false,eventIds:[e.id]}))})
  `,
  )
  push('ticket', 1)
  await call('flow.analyze', loop.id)
  sql.exec("UPDATE tasks SET status='failed'")
  await call('flow.update', loop.id, { batch: 2 })
  push('another', 2)
  push('ticket', 3)
  await assert.rejects(call('flow.analyze', loop.id), /失败任务/)
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 1)
  assert.equal(sql.prepare('SELECT count(*) n FROM task_events').get().n, 1)
  assert.deepEqual(
    sql
      .prepare('SELECT status FROM tasks')
      .all()
      .map((r) => r.status),
    ['failed'],
  )
  assert.equal((await call('flow.history', loop.id))[0].status, 'failed')
})

test('agent response accepts surrounding prose and nested JSON with escaped quotes and braces', async (t) => {
  const { call, push, loop } = await flow(
    t,
    `
    console.log('说明 {not JSON}，结果如下')
    reply({decisions:[{action:'IGNORE',eventIds:[p.events[0].id],reason:p.events[0].content}]})
    console.log('另一个对象 {"decisions":[]}')
  `,
  )
  const reason = JSON.stringify({ msg: '} " {', path: 'a\\b' })
  push(reason, 1)
  assert.equal((await call('flow.analyze', loop.id)).decisions[0].reason, reason)
})

test('batch references resolve to real IDs and malformed evidence never advances cursors', async (t) => {
  const { call, loop, push, sql } = await flow(
    t,
    `
   const ids=p.events.map(e=>e.ref)
   if(p.rules==='invalid') ids.push('E21')
   reply({decisions:[{action:'CREATE',key:'test',content:'review',reason:'input',confirm:true,eventIds:ids}]})
 `,
  )
  for (let id = 1; id <= 20; id++) push('item ' + id, id)
  await call('flow.update', loop.id, { batch: 20, analyzePrompt: 'invalid' })
  await assert.rejects(call('flow.analyze', loop.id), /本批次之外/)
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 0)
  assert.equal(sql.prepare('select count(*) n from tasks').get().n, 0)
  await call('flow.update', loop.id, { analyzePrompt: 'retry' })
  const result = await call('flow.analyze', loop.id)
  const ids = sql
    .prepare('select id from events order by rowid')
    .all()
    .map((r) => r.id)
  assert.deepEqual(result.decisions[0].eventIds, ids)
  assert.equal((await call('work.detail', result.decisions[0].taskId)).events.length, 20)
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 20)
})

test('lost cursor rows are repaired instead of silently skipping analysis', async (t) => {
  const { call, push, loop, sql } = await flow(
    t,
    `const e=p.events[0];reply({decisions:[{action:'CREATE',key:'k',reason:'r',eventIds:[e.id],content:e.content,confirm:false}]})`,
  )
  push('CREATE 恢复后仍要分析', 1)
  sql.prepare('DELETE FROM loop_event_cursors WHERE loop_id=?').run(loop.id)
  const r = await call('flow.analyze', loop.id)
  assert.notEqual(r.skipped, true)
  assert.equal(r.decisions.length, 1)
  assert.equal((await call('flow.cursors', loop.id))[0].seq > 0, true)
  assert.equal(
    sql.prepare("SELECT count(*) n FROM audit_log WHERE action='cursor_repair' AND target_id=?").get(loop.id).n,
    1,
  )
})
