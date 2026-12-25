const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const { flow } = require('../scripts/core-fixture.cjs')
const program = `
const learned=p.skill.references.some(f=>f.path==='references/report.md' && require('fs').readFileSync(p.skill.root+'/'+f.path,'utf8').includes('concise'))
if(p.stage==='analyze'){
 reply({decisions:p.events.map(e=>({action:'CREATE',key:e.id,confirm:false,content:learned?'concise':'missing',eventIds:[e.id],reason:'user'}))})
}else if(p.stage==='execute')reply({status:'succeeded',result:learned?'concise':'missing'})
else reply({lessons:p.events.map(e=>({file:'references/report.md',topic:e.content.split('-')[0],body:'concise demo@example.org',evidence:[e.id]}))})
`
test('independent evidence, redaction, approval, adoption by analysis and execution, reject and rollback', async (t) => {
  const { skill, push, call, loop, home } = await flow(t, program)
  if (process.env.OKLOOP_SAMPLE_SKILL) {
    fs.cpSync(process.env.OKLOOP_SAMPLE_SKILL, skill.root, {
      recursive: true,
      filter: (p) => require('node:path').basename(p) !== '.git' && !fs.lstatSync(p).isSymbolicLink(),
    })
  }
  const original = fs.readFileSync(skill.root + '/SKILL.md', 'utf8')
  const evolve = () => call('flow.evolve', loop.id)
  const file = skill.root + '/references/report.md'
  push('report-1')
  assert.equal((await evolve()).patch, null)
  assert.equal((await evolve()).skipped, true)
  push('report-2')
  const { patch } = await evolve()
  assert.ok(patch)
  assert.equal(fs.existsSync(file), false)
  const proposal = await call('evolution.detail', patch)
  assert.match(proposal.diff, /脱敏/)
  assert.doesNotMatch(proposal.diff, /example.org/)
  await call('personal.update', skill.id, { readonly: ['references'] })
  await assert.rejects(call('evolution.approve', patch), /只读/)
  await call('personal.update', skill.id, { readonly: ['SKILL.md'] })
  await call('evolution.approve', patch)
  await call('flow.update', loop.id, { trustExecutor: true })
  const decision = (await call('flow.analyze', loop.id)).decisions[0]
  assert.equal(decision.content, 'concise')
  await call('flow.execute', loop.id)
  assert.equal((await call('work.detail', decision.taskId)).result, 'concise')
  push('second-1')
  await evolve()
  push('second-2')
  const second = await evolve()
  assert.equal((await call('evolution.reject', second.patch)).status, 'rejected')
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /second/)
  await call('evolution.rollback', patch)
  assert.equal(fs.existsSync(file), false)
  assert.equal(fs.readFileSync(skill.root + '/SKILL.md', 'utf8'), original)
})
test('shared Skill serializes competing patches and preserves human changes and unrelated Git edits', async (t) => {
  const { skill, push, call, loop, config, create, agents } = await flow(t, program)
  const git = (...args) =>
    require('node:child_process').execFileSync('git', ['-C', skill.root, ...args], { encoding: 'utf8' })
  git('init', '-q')
  git('config', 'user.name', 'test')
  git('config', 'user.email', 'test@localhost')
  git('config', 'commit.gpgsign', 'false')
  git('add', 'SKILL.md')
  git('commit', '-qm', 'initial')
  fs.appendFileSync(skill.root + '/SKILL.md', 'human edit')
  await call('personal.update', skill.id, { commit: true })
  agents.command({ action: 'update', id: config.evolveAgent, data: { concurrency: 2 } })
  const other = await create('flow', config)
  const run = () => Promise.all([loop, other].map((c) => call('flow.evolve', c.id)))
  push('rule-1')
  await run()
  push('rule-2')
  const pairs = await run()
  const results = await Promise.allSettled(pairs.map((p) => call('evolution.approve', p.patch)))
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.match(git('log', '-1', '--oneline'), /OkLoop/)
  assert.match(git('diff'), /human edit/)
  const file = skill.root + '/references/report.md'
  fs.appendFileSync(file, 'manual')
  await assert.rejects(
    call('evolution.rollback', results.find((r) => r.status === 'fulfilled').value.id),
    /变化/,
  )
  assert.match(fs.readFileSync(file, 'utf8'), /manual/)
})

test('startup reconciles interrupted approval and rollback without overwriting manual edits', async (t) => {
  const { skill, push, loop, call, sql, agents, core } = await flow(t, program)
  push('topic-1')
  await call('flow.evolve', loop.id)
  push('topic-2')
  const { patch } = await call('flow.evolve', loop.id)
  const file = skill.root + '/references/report.md'
  const proposal = await call('evolution.detail', patch)
  core.stop()
  function recover() {
    sql.prepare("UPDATE patches SET status='writing' WHERE id=?").run(patch)
    const instance = require('../src/server/core').core(sql, agents)
    instance.stop()
    return sql.prepare('SELECT status FROM patches WHERE id=?').get(patch).status
  }
  const lesson = () => sql.prepare('SELECT state FROM lessons').get().state
  assert.equal(recover(), 'pending')
  assert.equal(lesson(), 'verified')
  fs.mkdirSync(skill.root + '/references', { recursive: true })
  fs.writeFileSync(file, 'manual')
  assert.equal(recover(), 'pending')
  assert.equal(fs.readFileSync(file, 'utf8'), 'manual')
  fs.writeFileSync(file, proposal.after_text)
  assert.equal(recover(), 'applied')
  assert.equal(lesson(), 'applied')
  assert.equal(recover(), 'applied')
  fs.unlinkSync(file)
  assert.equal(recover(), 'rolled_back')
  assert.equal(lesson(), 'candidate')
})

test('interruption after file replacement recovers approval and rollback exactly once', async (t) => {
  const { skill, push, loop, call, sql, agents, core } = await flow(t, program)
  const file = skill.root + '/references/report.md'
  fs.mkdirSync(skill.root + '/references', { recursive: true })
  fs.writeFileSync(file, 'original\n')
  push('topic-1')
  await call('flow.evolve', loop.id)
  push('topic-2')
  const { patch } = await call('flow.evolve', loop.id)
  const after = (await call('evolution.detail', patch)).after_text
  let service = core
  const restart = () => {
    service.stop()
    service = require('../src/server/core').core(sql, agents)
  }
  for (const [action, expected, contents] of [
    ['approve', 'applied', after],
    ['rollback', 'rolled_back', 'original\n'],
  ]) {
    sql.exec(
      "CREATE TRIGGER interrupt BEFORE UPDATE ON patches WHEN OLD.status='writing' BEGIN SELECT RAISE(ABORT,'crash'); END",
    )
    await assert.rejects(service.command({ action: 'evolution.' + action, id: patch }), /crash/)
    sql.exec('DROP TRIGGER interrupt')
    const row = sql.prepare('SELECT status,detail FROM patches').get()
    assert.equal(row.status, 'writing')
    assert.equal(JSON.parse(row.detail).rollback, action === 'rollback')
    assert.equal(fs.readFileSync(file, 'utf8'), contents)
    restart()
    restart()
    assert.equal(sql.prepare('SELECT status FROM patches').get().status, expected)
    assert.equal(
      sql.prepare('SELECT count(*) n FROM audit_log WHERE action=? AND target_id=?').get(expected, patch)
        .n,
      1,
    )
    assert.equal(fs.readFileSync(file, 'utf8'), contents)
  }
  service.stop()
})

test('indexed Skill routes lessons to separate documents and ignores schedules', async t => {
  const { skill, push, call, loop } = await flow(t, `
    if (!p.skill.index.includes('tone.md') || p.skill.index.includes('schedules/') ||
        !p.skill.evolution.includes('verify') || p.skill.references.length) throw Error('bad context')
    reply({lessons:['tone','tools','unassigned'].map(topic=>({
      file:topic==='unassigned'?'':'references/'+topic+'.md',heading:'## Notes',
      topic,body:'verified',evidence:p.events.map(e=>e.id)
    }))})`)
  const dir = skill.root + '/references/'
  fs.mkdirSync(dir + 'evolution')
  fs.writeFileSync(dir + 'evolution/rules.md', 'verify')
  fs.writeFileSync(dir + 'INDEX.md', 'references/tone.md\nreferences/tools.md\nschedules/INDEX.md')
  const before = '## Notes\nold\n## Other\nkeep\n'
  for (const name of ['tone', 'tools']) fs.writeFileSync(dir + name + '.md', before)
  push('one')
  push('two')
  const { patches } = await call('flow.evolve', loop.id)
  assert.equal(patches.length, 2)
  const patch = await call('evolution.approve', patches[0])
  assert.equal(patch.detail.file, 'references/tone.md')
  assert.match(fs.readFileSync(dir + 'tone.md','utf8'), /tone · verified\n\n## Other/)
  assert.equal(fs.readFileSync(dir + 'tools.md','utf8'), before)
  assert.equal(fs.existsSync(dir + 'okloop.md'), false)
  const lessons = await call('evolution.lessons', skill.id)
  assert.equal(lessons.find(l=>l.topic==='unassigned').state, 'candidate')
  const forgotten = await call('evolution.forget', patch.detail.entries[0].id)
  assert.equal((await call('evolution.detail', forgotten.patch)).detail.file, patch.detail.file)
  await call('evolution.rollback', patches[0])
  assert.equal(fs.readFileSync(dir + 'tone.md','utf8'), before)
})

test('evolution skips protected destinations without stalling offsets', async t => {
  const { call, push, loop, sql, skill } = await flow(t, `
    reply({lessons:[{file:p.rules,topic:'bad-'+p.rules,body:'bad',evidence:p.events.map(e=>e.id)}]})`)
  for (const file of ['references/INDEX.md','references/work-content.md','references/../SKILL.md',
      'schedules/test.md','references/okloop.md','references/knowledge/reading/originals/raw.md']) {
    push('one-' + file)
    push('two-' + file)
    await call('flow.update', loop.id, { evolvePrompt: file })
    const r = await call('flow.evolve', loop.id)
    assert.equal(r.patches.length, 0)
    assert.equal(r.skipped.length, 1)
    assert.equal(r.skipped[0].file, file)
    assert.match(r.skipped[0].reason, /路径/)
  }
  assert.equal((await call('evolution.lessons', skill.id)).length, 0)
  assert.ok(sql.prepare("SELECT count(*) n FROM evolution_offsets WHERE stream NOT LIKE 'floor:%'").get().n > 0)
})

test('evolution mixed round skips disallowed INDEX.md and saves valid target', async t => {
  const { call, push, loop, skill, sql } = await flow(t, `
    reply({lessons:[
      {file:'references/INDEX.md',topic:'禁写索引',body:'should skip',evidence:p.events.map(e=>e.id)},
      {file:'references/valid.md',topic:'有效经验',body:'should keep',evidence:p.events.map(e=>e.id)}
    ]})`)
  push('one')
  push('two')
  const r = await call('flow.evolve', loop.id)
  assert.equal(r.patches.length, 1)
  assert.equal(r.lessons.length, 1)
  assert.equal(r.lessons[0].topic, '有效经验')
  assert.equal(r.skipped.length, 1)
  assert.equal(r.skipped[0].file, 'references/INDEX.md')
  const lessons = await call('evolution.lessons', skill.id)
  assert.equal(lessons.length, 1)
  assert.equal(lessons[0].topic, '有效经验')
  assert.ok(sql.prepare("SELECT count(*) n FROM evolution_offsets WHERE stream NOT LIKE 'floor:%'").get().n > 0)
})

test('evolution accepts detailed lessons up to 2000 chars and rejects oversized bodies', async (t) => {
  const { call, push, loop } = await flow(
    t,
    `reply({lessons:[{file:'references/report.md',topic:'详细经验',body:'详'.repeat(Number(p.rules)),evidence:p.events.map(e=>e.id)}]})`,
  )
  push('one', 1)
  push('two', 2)
  await call('flow.update', loop.id, { evolvePrompt: '2001' })
  await assert.rejects(call('flow.evolve', loop.id), /1–2000 字符/)
  await call('flow.update', loop.id, { evolvePrompt: '900' })
  const r = await call('flow.evolve', loop.id)
  assert.equal(r.observations, 1)
})
