const test = require('node:test'),
  assert = require('node:assert/strict')
const { flow } = require('../scripts/core-fixture.cjs')
test('independent cursors, agent failure, evidence, create/update/cancel and dedup', async (t) => {
  const { call, push, loop, create, config, sql } = await flow(
    t,
    `
 if(!p.skill.instructions.includes('demo')||p.rules==='fail')process.exit(1)
 reply({decisions:p.events.map(e=>({action:e.content.split(' ')[0],key:'ticket',reason:'sample',eventIds:[e.id],content:e.content,confirm:false}))})
 `,
  )
  const other = await create('flow', { ...config, analyzePrompt: 'fail' })
  const run = () => call('flow.analyze', loop.id)
  const task = () => sql.prepare('SELECT * FROM tasks WHERE loop_id=?').get(loop.id)
  push('CREATE 提出问题', 1)
  await run()
  assert.equal(task().status, 'pending')
  await assert.rejects(call('flow.analyze', other.id))
  assert.equal((await call('flow.cursors', other.id))[0].seq, 0)
  push('UPDATE 补充细节', 2)
  await run()
  assert.match(task().content, /补充/)
  push('CANCEL 问题已解决', 3)
  await run()
  assert.equal(task().status, 'cancelled')
  assert.equal(sql.prepare('SELECT count(*) n FROM task_events').get().n, 3)
  assert.equal((await run()).skipped, true)
  await call('flow.update', other.id, { analyzePrompt: 'retry' })
  // One window holds all three events, so the other Loop catches up in a single run.
  await call('flow.analyze', other.id)
  assert.equal((await call('flow.cursors', other.id))[0].seq, 3)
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
  await call('flow.update', loop.id, { analyzePrompt: 'invalid' })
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

test('analysis consumes whole collection batches in completion order', async (t) => {
  const { call, push, loop, sql, source } = await flow(
    t,
    `reply({decisions:[{action:'IGNORE',eventIds:p.events.map(e=>e.ref),reason:p.events.map(e=>e.content).join(',')}]})`,
  )
  await assert.rejects(call('flow.update', loop.id, { batch: 20 }), /无效字段 batch/)
  await assert.rejects(call('flow.update', loop.id, { analyzeWindowMs: 600000 }), /无效字段/)
  await assert.rejects(call('flow.update', loop.id, { analyzeMaxEvents: 0 }), /上限/)
  // Each push request is one batch: [e0,e1], [e2], [e3,e4,e5].
  const pushMany = (texts) => texts.forEach((x) => push(x, x))
  pushMany(['e0'])
  const b0 = sql.prepare('SELECT batch_id FROM events WHERE rowid=1').get().batch_id
  push('e1', 'e1')
  sql.prepare('UPDATE events SET batch_id=? WHERE rowid=2').run(b0)
  sql.prepare("DELETE FROM event_batches WHERE id<>? AND id=(SELECT batch_id FROM events WHERE rowid=2)").run(b0)
  pushMany(['e2'])
  pushMany(['e3', 'e4', 'e5'])
  const b3 = sql.prepare('SELECT batch_id FROM events WHERE rowid=4').get().batch_id
  sql.prepare('UPDATE events SET batch_id=? WHERE rowid IN (5,6)').run(b3)
  // An unfinished batch blocks itself and everything after it from the same source.
  sql.prepare('UPDATE event_batches SET finished_at=NULL WHERE id=?').run(b3)
  await call('flow.update', loop.id, { analyzeMaxEvents: 3 })
  const overview = async () => (await call('monitor.overview')).loops[0].nextBatch
  assert.equal(await overview(), 3)
  const first = await call('flow.analyze', loop.id)
  assert.equal(first.decisions[0].reason, 'e0,e1,e2')
  assert.equal(first.input.batches.length, 2)
  assert.equal((await call('flow.analyze', loop.id)).skipped, true)
  sql.prepare('UPDATE event_batches SET finished_at=? WHERE id=?').run(Date.now(), b3)
  assert.equal((await call('flow.analyze', loop.id)).decisions[0].reason, 'e3,e4,e5')
  // A batch larger than the limit is split, its remainder comes next.
  ;['x1', 'x2', 'x3', 'x4'].forEach((x) => push(x, x))
  const bx = sql.prepare("SELECT batch_id FROM events WHERE source_event_id='x1'").get().batch_id
  sql.prepare("UPDATE events SET batch_id=? WHERE source_event_id LIKE 'x%'").run(bx)
  assert.equal((await call('flow.analyze', loop.id)).decisions[0].reason, 'x1,x2,x3')
  assert.equal((await call('flow.analyze', loop.id)).decisions[0].reason, 'x4')
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 10)
  assert.equal(source.mode, 'push')
})

test('a single batch runs immediately, including while execution is busy', async (t) => {
  const { call, push, loop, core, agents, agent } = await flow(t, `
    if(p.stage==='analyze')reply({decisions:p.events.map(e=>({action:'CREATE',key:e.id,content:e.content,confirm:false,eventIds:[e.ref],reason:'r'}))})
    else setTimeout(()=>reply({status:'succeeded',result:'ok'}),500)`)
  agents.command({ action: 'update', id: agent.id, data: { concurrency: 2 } })
  await call('flow.update', loop.id, { enabled: true, trustExecutor: true, evolveAgent: '' })
  core.begin(assert.fail)
  const wait = async check => {
    for (let i = 0; i < 150; i++) {
      if (await check()) return
      await new Promise(r => setTimeout(r, 20))
    }
    assert.fail('stage did not start')
  }
  push('a', 'a')
  await wait(async () => (await call('flow.status', loop.id)).execute.running)
  push('b', 'b')
  await wait(async () => (await call('work.list', loop.id)).length === 2)
  await wait(async () => (await call('work.list', loop.id)).every(t => t.status === 'succeeded'))
  const runs = await call('flow.history', loop.id)
  assert.deepEqual(runs.map(r => r.stage), ['execute', 'analyze', 'execute', 'analyze'])
  assert.ok(runs[1].started < runs[2].ended)
  assert.ok(runs[0].started >= runs[2].ended)
})

test('recall brings same-session history and open tasks into analysis', async (t) => {
  const { call, core, source, loop, sql } = await flow(
    t,
    `if(p.events.some(e=>e.content==='later'))reply({decisions:[{action:'IGNORE',eventIds:p.events.map(e=>e.ref),reason:JSON.stringify({h:p.history.map(h=>h.content+':'+h.why+':'+h.author),t:p.tasks.map(t=>t.key)})}]})
     else reply({decisions:[{action:'CREATE',key:'k1',content:'follow up',confirm:true,eventIds:['E1'],reason:'r'}]})`,
  )
  const send = (e) => core.push(source.id, JSON.stringify(e), 'Bearer ' + source.token)
  sql.prepare("UPDATE datasources SET config_json=json_set(config_json,'$.ownerId','me') WHERE id=?").run(source.id)
  send({ id: 'm1', text: '订单同步失败需要处理', sessionId: 's1', senderId: 'me' })
  await call('flow.analyze', loop.id)
  send({ id: 'm2', text: 'unrelated', sessionId: 's2' })
  send({ id: 'm3', text: 'later', sessionId: 's1' })
  sql.prepare("UPDATE events SET batch_id=(SELECT batch_id FROM events WHERE source_event_id='m3') WHERE source_event_id='m2'").run()
  const r = await call('flow.analyze', loop.id)
  const seen = JSON.parse(r.decisions.find((d) => d.reason.startsWith('{')).reason)
  assert.deepEqual(seen.h, ['订单同步失败需要处理:session:self'])
  assert.deepEqual(seen.t, ['k1'])
  assert.deepEqual(r.recall.tasks, ['k1'])
})

test('execution is a queue with routing by task type and automatic retry', async (t) => {
  const { call, push, loop, sql } = await flow(
    t,
    `if(p.stage==='execute'){
       const fail=p.task.content==='flaky'&&p.task.attempt<2
       reply({status:fail?'failed':'succeeded',noEffect:fail,evidence:fail?[]:[{type:'issue',id:'test',receipt:'created'}],result:(p.taskType?.key||'none')+':'+p.idempotencyKey.startsWith('okloop-')+':'+p.task.attempt})
     }else reply({decisions:p.events.map(e=>({action:'CREATE',key:e.content,type:e.content==='flaky'?'issue':e.content==='odd'?'made_up':'note',content:e.content,confirm:false,reason:'r',eventIds:[e.ref]}))})`,
  )
  await assert.rejects(call('flow.update', loop.id, { taskTypes: [{ key: 'Bad', name: 'x' }] }), /任务类型/)
  await call('flow.update', loop.id, {
    trustExecutor: true,
    taskTypes: [
      { key: 'note', name: '记录', confirm: 'never' },
      { key: 'issue', name: '建 issue', access: 'write', allowedTools: ['Bash(multica *)'], confirm: 'never' },
    ],
  })
  ;['a', 'flaky', 'odd'].forEach((x) => push(x, x))
  await call('flow.analyze', loop.id)
  const row = (content) => sql.prepare('SELECT * FROM tasks WHERE content=?').get(content)
  // An unknown type never runs without a person.
  assert.equal(row('odd').status, 'waiting_hitl')
  assert.equal(row('odd').task_type, 'auto:made_up')
  assert.equal(row('flaky').task_type, 'issue')
  await call('flow.execute', loop.id)
  assert.equal(row('a').status, 'succeeded')
  assert.equal(row('a').result, 'note:true:1')
  assert.equal(row('flaky').status, 'pending')
  assert.ok(row('flaky').retry_at > Date.now())
  assert.equal((await call('flow.execute', loop.id)).skipped, true)
  sql.prepare("UPDATE tasks SET retry_at=? WHERE content='flaky'").run(Date.now() - 1)
  await call('flow.execute', loop.id)
  assert.equal(row('flaky').status, 'succeeded')
  assert.equal(row('flaky').result, 'issue:true:2')
  assert.equal(sql.prepare("SELECT count(*) n FROM task_logs WHERE task_id=?").get(row('flaky').id).n, 2)
  // 旧的结构化规则会生成等价的 Markdown 表格；保存表格时解析回结构化规则
  const saved = (await call('flow.list')).find((x) => x.id === loop.id)
  assert.match(saved.taskRules, /\| 建 issue \|.*\| 无需确认 \| 可写 \| `Bash\(multica \*\)` \|/)
  await assert.rejects(call('flow.update', loop.id, { taskRules: '| 规则 | 人工确认 |\n|---|---|\n| x | 偶尔 |' }), /第 3 行/)
  await call('flow.update', loop.id, { taskRules: '| 规则 | 什么时候用 | 人工确认 |\n|---|---|---|\n| 记录 | 随手记 | 无需确认 |\n\n先查重' })
  const kept = (await call('flow.list')).find((x) => x.id === loop.id)
  await call('flow.update', loop.id, { taskTypes: kept.taskTypes })
  assert.match((await call('flow.list')).find((x) => x.id === loop.id).taskRules, /先查重/)
  const next = (await call('flow.list')).find((x) => x.id === loop.id)
  assert.deepEqual(next.taskTypes.map((x) => [x.name, x.confirm, x.access]), [['记录', 'never', 'none']])
  // 人可以把待确认任务改归到另一条规则，权限跟着规则走
  await call('flow.update', loop.id, { taskRules: '| 规则 | 人工确认 | 权限 |\n|---|---|---|\n| 排查 | 无需确认 | 只读 |\n| 回复 | 始终确认 | 可写 |' })
  const rules = (await call('flow.list')).find((x) => x.id === loop.id).taskTypes
  const [inbox] = (await call('work.inbox')).filter((x) => x.id === row('odd').id)
  assert.deepEqual(inbox.types.map((x) => [x.name, x.access]), [['排查', 'read'], ['回复', 'write']])
  assert.equal(inbox.typeName, null)
  await assert.rejects(call('work.retype', row('odd').id, { type: 'nope' }), /规则不存在/)
  await assert.rejects(call('work.retype', row('a').id, { type: rules[1].key }), /状态/)
  await call('work.retype', row('odd').id, { type: rules[1].key })
  assert.equal(row('odd').task_type, rules[1].key)
  assert.equal(row('odd').status, 'waiting_hitl')
  assert.equal((await call('work.inbox')).find((x) => x.id === row('odd').id).typeName, '回复')
  assert.equal(sql.prepare("SELECT count(*) n FROM audit_log WHERE action='retype'").get().n, 1)
  // 人已经做过：直接记为完成，不调用 Agent，写执行记录供自进化使用
  const before = (await call('flow.status', loop.id)).evolve.corrections
  await assert.rejects(call('work.done', row('a').id, {}), /状态/)
  await assert.rejects(call('work.done', row('odd').id, { text: 1 }), /字符串/)
  const done = await call('work.done', row('odd').id, { text: '已在企信回复：我看下' })
  assert.equal(done.status, 'succeeded')
  assert.equal(done.result, '人工已处理：已在企信回复：我看下')
  assert.match(done.feedback, /我看下/)
  const log = sql.prepare('SELECT * FROM task_logs WHERE task_id=?').get(done.id)
  assert.equal(log.status, 'succeeded')
  assert.equal(log.agent_run_id, null)
  assert.equal((await call('flow.status', loop.id)).evolve.corrections, before + 1)
  assert.ok(!(await call('work.inbox')).some((x) => x.id === done.id))
  await assert.rejects(call('work.done', done.id, {}), /状态/)
})

test('evolution waits for enough results unless a person corrected a task', async (t) => {
  const { call, push, loop } = await flow(
    t,
    `if(p.stage==='evolve')reply({lessons:[]})
     else reply({decisions:p.events.map(e=>({action:'CREATE',key:e.content,content:e.content,confirm:true,reason:'r',eventIds:[e.ref]}))})`,
  )
  await call('flow.update', loop.id, { evolveMinItems: 3 })
  const status = async () => (await call('flow.status', loop.id)).evolve
  push('a', 'a')
  await call('flow.analyze', loop.id)
  assert.equal((await status()).ready, false)
  assert.equal((await status()).items, 1)
  push('b', 'b')
  await call('flow.analyze', loop.id)
  push('c', 'c')
  await call('flow.analyze', loop.id)
  assert.equal((await status()).ready, true)
  await call('flow.evolve', loop.id)
  assert.equal((await status()).ready, false)
  const [task] = await call('work.list', loop.id, { status: 'waiting_hitl' })
  await call('work.reject', task.id)
  assert.equal((await status()).corrections, 1)
  assert.equal((await status()).ready, true)
  const analyze = (await call('flow.status', loop.id)).analyze
  assert.equal(analyze.ready, false)
  assert.equal(analyze.trigger, 'auto')
})

test('saving while a stage runs is validated, deferred and applied when the stage ends', async (t) => {
  const { call, push, loop, sql } = await flow(
    t,
    `setTimeout(()=>reply({decisions:p.events.map(e=>({action:'CREATE',key:e.content,content:e.content,confirm:false,reason:'r',eventIds:[e.ref]}))}),600)`,
  )
  push('a', 'a')
  const running = call('flow.analyze', loop.id)
  await new Promise((r) => setTimeout(r, 100))
  await assert.rejects(call('flow.update', loop.id, { name: '' }), /名称/)
  const saved = await call('flow.update', loop.id, { name: 'renamed' })
  assert.equal(saved.pendingApply, true)
  assert.equal((await call('flow.status', loop.id)).pendingApply, true)
  assert.equal((await call('flow.list')).find((x) => x.id === loop.id).name, 'renamed')
  await assert.rejects(call('flow.execute', loop.id), /当前阶段结束后生效/)
  await call('flow.update', loop.id, { analyzeMaxEvents: 50 })
  await running
  const stored = JSON.parse(sql.prepare('SELECT config FROM flow_config WHERE id=?').get(loop.id).config)
  assert.equal(stored.name, 'renamed')
  assert.equal(stored.analyzeMaxEvents, 50)
  assert.equal((await call('flow.status', loop.id)).pendingApply, false)
})

test('analyze passes senderName, sessionName and chatType for chat messages', async (t) => {
  const { call, core, source, loop } = await flow(
    t,
    `reply({decisions:p.events.map(e=>({action:'IGNORE',eventIds:[e.ref],reason:JSON.stringify({chatType:e.chatType,senderName:e.senderName,sessionName:e.sessionName,senderId:e.senderId})}))})`,
  )
  const send = (obj) => core.push(source.id, JSON.stringify(obj), 'Bearer ' + source.token)
  send({ id: 'c1', content: '查下接口', sessionCategory: 'S', senderId: 10750, senderName: '张三' })
  send({ id: 'c2', content: '看下告警', sessionCategory: 'D', sessionName: '研发监控中心', senderId: 8017, senderName: '李四' })
  const r = await call('flow.analyze', loop.id)
  assert.deepEqual(
    r.decisions.map((d) => JSON.parse(d.reason)),
    [
      { chatType: '私聊', senderName: '张三' },
      { chatType: '群聊', senderName: '李四', sessionName: '研发监控中心' },
    ],
  )
})

test('apply records skipped outcome on duplicate CREATE and non-editable UPDATE/CANCEL', async (t) => {
  const { call, core, source, loop, sql } = await flow(
    t,
    `const e = p.events[0]
    if (e.content === 'create1') reply({decisions:[{action:'CREATE',key:'k1',eventIds:[e.ref],content:'first',confirm:false,reason:'new'}]})
    else if (e.content === 'create2') reply({decisions:[{action:'CREATE',key:'k1',eventIds:[e.ref],content:'dup',confirm:false,reason:'dup'}]})
    else if (e.content === 'update_done') reply({decisions:[{action:'UPDATE',key:'k1',eventIds:[e.ref],content:'upd',confirm:false,reason:'upd'}]})
    else reply({decisions:[{action:'CANCEL',key:'k1',eventIds:[e.ref],content:'',confirm:false,reason:'can'}]})`,
  )
  const send = (id, content) => core.push(source.id, JSON.stringify({ id, content }), 'Bearer ' + source.token)
  send('e1', 'create1')
  const r1 = await call('flow.analyze', loop.id)
  assert.equal(r1.decisions[0].outcome, undefined)

  send('e2', 'create2')
  const r2 = await call('flow.analyze', loop.id)
  assert.equal(r2.decisions[0].outcome, 'skipped')
  assert.match(r2.decisions[0].note, /任务已存在/)

  sql.prepare("UPDATE tasks SET status='succeeded' WHERE loop_id=? AND task_key='k1'").run(loop.id)
  send('e3', 'update_done')
  const r3 = await call('flow.analyze', loop.id)
  assert.equal(r3.decisions[0].outcome, 'skipped')
  assert.match(r3.decisions[0].note, /无法更新/)

  send('e4', 'cancel_done')
  const r4 = await call('flow.analyze', loop.id)
  assert.equal(r4.decisions[0].outcome, 'skipped')
  assert.match(r4.decisions[0].note, /无法取消/)
})

test('record-only sources do not create tasks', async (t) => {
  const { call, loop, source, sql, core } = await flow(
    t,
    `reply({decisions:[{action:'CREATE',key:'k',content:p.events[0].content,confirm:false,eventIds:['E1'],reason:'r'}]})`,
  )
  await call('receiver.update', source.id, { recordOnly: true })
  core.push(source.id, JSON.stringify({ text: 'merged', id: 'g1', senderId: 7 }), 'Bearer ' + source.token)
  const r = await call('flow.analyze', loop.id)
  assert.equal(r.decisions[0].outcome, 'skipped')
  assert.match(r.decisions[0].note, /只作记录/)
  assert.equal(sql.prepare('SELECT count(*) n FROM tasks').get().n, 0)
  assert.equal((await call('flow.cursors', loop.id))[0].seq, 1)
})

test('analysis continues the same loop session and sees recent execution results', async (t) => {
  const { call, push, loop, sql } = await flow(
    t,
    `reply({decisions:p.events.map(e=>({action:'IGNORE',key:e.id,reason:(p.outcomes||[]).map(o=>o.result).join(',')||'none',eventIds:[e.ref],content:'x',confirm:false}))})`,
  )
  push('first', 's1')
  await call('flow.analyze', loop.id)
  const first = sql.prepare("SELECT session_id FROM agent_runs ORDER BY rowid DESC LIMIT 1").get().session_id
  sql.prepare(
    "INSERT INTO tasks(id,loop_id,skill,content,status,created_at,updated_at,result,task_key) VALUES(?,?,?,?,?,?,?,?,?)",
  ).run('done1', loop.id, sql.prepare('SELECT skill_id FROM flow_config WHERE id=?').get(loop.id).skill_id, '已回复', 'succeeded', Date.now(), Date.now(), '已在企信回复：我看下', 'done-key')
  push('second', 's2')
  const again = await call('flow.analyze', loop.id)
  const second = sql.prepare("SELECT session_id, body FROM agent_runs ORDER BY rowid DESC LIMIT 1").get()
  assert.equal(second.session_id, first)
  assert.match(again.decisions[0].reason, /我看下/)
  assert.equal(sql.prepare('SELECT turns FROM loop_sessions WHERE loop_id=?').get(loop.id).turns, 2)
})
