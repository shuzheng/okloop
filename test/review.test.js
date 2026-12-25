const test = require('node:test')
const assert = require('node:assert/strict')
const { flow } = require('../scripts/core-fixture.cjs')

test('open categories, linked lifecycle and all four streams survive a large input', async t => {
  const { call, loop, push, agents } = await flow(t, `
    if (p.stage==='analyze') reply({decisions:p.events.map(e=>({action:'CREATE',confirm:true,
      key:e.id,type:'专利调研',content:e.content,eventIds:[e.ref],reason:'research'}))})
    else if(p.stage==='execute') reply({status:'succeeded', result:p.category + '/' + p.access})
    else reply({lessons:[]})
  `)
  await call('flow.update',loop.id,{trustExecutor:true})
  push('request')
  const task = (await call('flow.analyze',loop.id)).decisions[0].taskId
  await call('work.supplement',task,{text:'include dates'})
  await call('work.approve',task)
  await call('flow.execute',loop.id)
  assert.equal((await call('work.detail',task)).result,'专利调研/read')
  for(let i=0;i<100;i++) push('x'.repeat(1500),i)
  const run = await call('flow.evolve',loop.id)
  const p = JSON.parse(agents.command({action:'result',id:run.agentRunId}).prompt)
  assert.ok(p.events.length>0 && p.events.length<101)
  assert.equal(p.feedback.length,2)
  assert.equal(p.executions.length,1)
  assert.equal(p.decisions.length,1)
  const [item] = p.lifecycle
  assert.equal(item.id,task)
  assert.equal(item.events[0].author,'self')
  assert.equal(item.decisions[0].reason,'research')
  assert.equal(item.actions.length,2)
  assert.equal(item.attempts[0].result,'专利调研/read')
})

test('only owner statements count, repeated turns in a session do not verify a preference', async t => {
  const { call, loop, source, core, skill } = await flow(t, `
    reply({lessons:[{file:'references/persona/tone.md',topic:'tone',body:'short',evidence:p.events.map(e=>e.id)}]})
  `)
  const send = data => core.push(source.id,JSON.stringify(data),'Bearer '+source.token)
  const run = () => call('flow.evolve',loop.id)
  send({senderId:8,role:'user',id:1})
  send({role:'user',id:2})
  send({role:'assistant',senderId:7,id:3})
  send({senderId:7,tagFromLabel:'bot',id:4})
  await run()
  assert.equal((await call('evolution.lessons',skill.id)).length,0)
  send({sessionId:'a',senderId:'7',id:5})
  send({sessionId:'a',senderId:7,id:6})
  assert.equal((await run()).patch,null)
  await call('personal.update',skill.id,{approval:false})
  await call('flow.update',loop.id,{evolveApproval:false,evolvePrompt:'所有变更必须经过人工审批。'})
  send({sessionId:'b',senderId:7,id:7})
  const r = await run()
  assert.equal(r.approval,true)
  assert.equal((await call('evolution.detail',r.patch)).status,'pending')
})

test('success and failure can validate a workflow across tasks, not retries or persona', async t => {
  const { call, loop, push, skill } = await flow(t, `
    if(p.stage==='analyze') reply({decisions:p.events.map(e=>({action:'CREATE',key:e.id,content:e.content,
      reason:'why',eventIds:[e.ref],confirm:false}))})
    else if(p.stage==='execute') reply({status:p.task.content==='bad'?'failed':'succeeded',result:'check'})
    else reply({lessons:['workflows','persona'].map(topic=>({topic,body:'verify',
      file:'references/'+topic+'/checks.md',evidence:p.executions.map(e=>e.id)}))})
  `)
  await call('flow.update',loop.id,{trustExecutor:true,executeRetries:0})
  push('bad')
  const id = (await call('flow.analyze',loop.id)).decisions[0].taskId
  await call('flow.execute',loop.id)
  await call('work.retry',id)
  await call('flow.execute',loop.id)
  assert.equal((await call('flow.evolve',loop.id)).patch,null)
  push('good')
  await call('flow.analyze',loop.id)
  await call('flow.execute',loop.id)
  const r = await call('flow.evolve',loop.id)
  assert.equal(r.patches.length,1)
  assert.equal((await call('evolution.detail',r.patch)).detail.entries[0].independent.length,2)
  assert.deepEqual((await call('evolution.lessons',skill.id)).map(x=>x.topic),['workflows'])
})

test('timer cadence and maximum wait are independent, with a 24 hour default', async t => {
  const { call, loop, push, sql } = await flow(t,`reply({decisions:[{action:'IGNORE',eventIds:['E1'],reason:'skip'}]})`)
  const c = await call('flow.update',loop.id,{evolveIntervalMs:60000,evolveMinItems:10})
  assert.equal(c.evolveMaxWaitMs,86400000)
  push('one')
  await call('flow.analyze',loop.id)
  sql.prepare("UPDATE phase_runs SET ended=? WHERE stage='analyze'").run(Date.now()-7200000)
  assert.equal((await call('flow.status',loop.id)).evolve.ready,false)
  await call('flow.update',loop.id,{evolveMaxWaitMs:3600000})
  assert.equal((await call('flow.status',loop.id)).evolve.ready,true)
})

test('manual work across reviews: peer confirmation links back to the owner without creating a task', async t => {
  const { call, core, source, loop, agents, skill } = await flow(t, `
    const thread = p.threads[0]
    if (!thread || !p.events.some(e=>e.content==='fixed')) reply({lessons:[]})
    else reply({lessons:[{topic:'endpoint',body:'check environment',file:'references/checks.md',
      evidence:thread.previous.filter(e=>e.author==='self').map(e=>e.id),
      outcomeIds:p.events.map(e=>e.id)}]})`)
  const send = (id, senderId, text, sessionId='one') =>
    core.push(source.id,JSON.stringify({id,senderId,text,sessionId}),'Bearer '+source.token)
  const run = () => call('flow.evolve',loop.id)
  send(1,8,'question')
  send(2,7,'private','two')
  await run()
  send(3,7,'check environment')
  await run()
  send(4,8,'fixed')
  const r = await run()
  const p = JSON.parse(agents.command({action:'result',id:r.agentRunId}).prompt)
  assert.deepEqual(p.threads[0].previous.map(e=>e.content),['question','check environment'])
  assert.equal(r.outcomeLinks[0].links[0].outcome,p.events[0].id)
  assert.equal(r.patch,null)
  const [lesson] = await call('evolution.lessons',skill.id)
  assert.equal(lesson.state,'candidate')
  assert.deepEqual(JSON.parse(lesson.evidence),[p.threads[0].previous[1].id])
  assert.deepEqual(await call('work.list',loop.id),[])
  assert.equal((await call('flow.cursors',loop.id))[0].seq,0)
  assert.equal((await run()).skipped,true)
})

test('event-only automatic review follows the binding floor and waits for a closed batch', async t => {
  const { call, core, source, create, config, sql, agents } = await flow(t,'reply({lessons:[]})')
  const send = id => core.push(source.id,JSON.stringify({id,senderId:7,text:id,sessionId:'one'}),'Bearer '+source.token)
  send('before')
  const loop = await create('flow',{...config,first:'now',analyzeTrigger:'manual',executeAgent:'',
    evolveMinEvents:1,enabled:true})
  send('after')
  sql.prepare("UPDATE event_batches SET finished_at=NULL WHERE id=(SELECT batch_id FROM events WHERE content='after')").run()
  const status = async () => (await call('flow.status',loop.id)).evolve
  assert.equal((await status()).ready,false)
  sql.prepare('UPDATE event_batches SET finished_at=?').run(Date.now())
  assert.equal((await status()).events,1)
  core.begin(assert.fail)
  for(let i=0;i<100 && (await status()).events;i++) await new Promise(r=>setTimeout(r,30))
  assert.equal((await status()).events,0)
  const history = await call('flow.history',loop.id)
  assert.deepEqual(history.map(r=>r.stage),['evolve'])
  const p = JSON.parse(agents.command({action:'result',id:history[0].detail.agentRunId}).prompt)
  assert.deepEqual(p.threads[0].previous,[])
  assert.deepEqual(p.events.map(e=>e.content),['after'])
})

test('opt-in owner activity validates methods, never chat messages or personal preferences', async t => {
  const { call, loop, source, core, skill } = await flow(t,`
    reply({lessons:['workflows','persona'].map(topic=>({topic,body:'verify',
      file:'references/'+topic+'/checks.md',evidence:p.events.map(e=>e.id)}))})
  `)
  await call('receiver.update',source.id,{personalActivity:true})
  for (const data of [{messageId:1},{role:'assistant'},{kind:'window',id:2},{kind:'browser',id:3}])
    core.push(source.id,JSON.stringify(data),'Bearer '+source.token)
  const r = await call('flow.evolve',loop.id)
  assert.equal(r.patches.length,1)
  const [lesson] = await call('evolution.lessons',skill.id)
  assert.equal(lesson.topic,'workflows')
  assert.equal(JSON.parse(lesson.evidence).length,2)
})
