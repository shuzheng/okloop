const test = require('node:test'),
  assert = require('node:assert/strict')
const { flow } = require('../scripts/core-fixture.cjs')
test('automatic, approval, same-session follow-up, edit, rejection, retry, cancellation and recovery', async (t) => {
  const { loop, call, push, sql, agents, core } = await flow(
    t,
    `
 if(typeof p==='string')throw Error()
 if(p.stage==='analyze'){
 const e=p.events[0];reply({decisions:[{action:'CREATE',key:e.id,confirm:e.content==='review',content:e.content,eventIds:[e.id],reason:'fixture'}]})
 }else reply({status:p.task.content==='ask'&&!p.task.approved?'waiting_hitl':p.task.content==='fail'?'failed':'succeeded',result:p.task.feedback||'ok'})
 `,
  )
  const run = () => call('flow.execute', loop.id)
  async function create(text) {
    push(text, crypto.randomUUID())
    return (await call('flow.analyze', loop.id)).decisions[0].taskId
  }
  const detail = (id) => call('work.detail', id)
  const auto = await create('auto')
  await assert.rejects(run(), /信任/)
  await call('flow.update', loop.id, { trustExecutor: true, executeRetries: 0 })
  await run()
  assert.equal((await detail(auto)).status, 'succeeded')
  await call('work.rerun', auto)
  await run()
  assert.equal((await detail(auto)).logs.length, 2)
  const review = await create('review')
  await call('work.edit', review, { text: 'new' })
  await call('work.approve', review)
  await run()
  assert.equal((await detail(review)).status, 'succeeded')
  const rejected = await create('review')
  await call('work.reject', rejected)
  assert.equal((await detail(rejected)).status, 'rejected')
  const ask = await create('ask')
  await run()
  assert.equal((await detail(ask)).status, 'waiting_hitl')
  await call('work.supplement', ask, { text: 'confirmed' })
  await call('work.approve', ask)
  await run()
  const r = await detail(ask)
  assert.equal(r.status, 'succeeded')
  assert.equal(r.logs[0].session_id, r.logs[1].session_id)
  assert.equal(r.result, 'confirmed')
  const fail = await create('fail')
  await run()
  assert.equal((await call('work.retry', fail)).status, 'pending')
  await call('work.cancel', fail)
  assert.equal((await detail(fail)).status, 'cancelled')
  assert.ok((await call('work.audit', ask)).length >= 2)
  sql.prepare("UPDATE tasks SET status='running' WHERE id=?").run(auto)
  const recovery = require('../src/server/core').core(sql, agents)
  assert.equal((await detail(auto)).uncertain, 1)
  await assert.rejects(call('work.approve', auto), /核对/)
  assert.equal((await run()).skipped, true)
  recovery.stop()
})

test('a lost task claim writes no log and never invokes the executor', async (t) => {
  const { loop, call, push, sql } = await flow(
    t,
    `
    reply({decisions:[{action:'CREATE',key:'ticket',eventIds:[p.events[0].id],content:'test',reason:'test',confirm:false}]})
  `,
  )
  push('test', 1)
  await call('flow.analyze', loop.id)
  await call('flow.update', loop.id, { trustExecutor: true })
  sql.exec(
    "CREATE TRIGGER lost BEFORE UPDATE OF status ON tasks WHEN NEW.status='running' BEGIN SELECT RAISE(IGNORE); END",
  )
  const before = sql.prepare('SELECT count(*) n FROM agent_runs').get().n
  assert.deepEqual((await call('flow.execute', loop.id)).results, [])
  assert.equal(sql.prepare('SELECT count(*) n FROM agent_runs').get().n, before)
  assert.equal(sql.prepare('SELECT count(*) n FROM task_logs').get().n, 0)
  assert.equal(sql.prepare('SELECT status FROM tasks').get().status, 'pending')
})
