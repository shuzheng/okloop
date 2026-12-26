const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { open } = require('../src/server/store')
const { registry, detect } = require('../src/server/agents')
function setup(t) {
  const home = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ok-agent-'))
  const db = open(home)
  t.after(() => {
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  return { home, sql: db.sql, cmd: registry(db.sql) }
}
test('discover executables without launching and validate persisted agents', (t) => {
  const { home, cmd } = setup(t)
  fs.writeFileSync(home + '/claude', '', { mode: 0o700 })
  assert.equal(detect(home)[0].type, 'claude')
  const data = { name: 'demo', command: 'test' }
  cmd({ action: 'create', data, dry: true })
  assert.deepEqual(cmd({ action: 'list' }), [])
  const { id } = cmd({ action: 'create', data })
  assert.equal(id.length, 26)
  assert.throws(() => cmd({ action: 'update', id, data: { args: 'bad' } }))
  cmd({ action: 'update', id, data: { concurrency: 2 } })
  assert.equal(cmd({ action: 'get', id }).concurrency, 2)
  cmd({ action: 'delete', id })
  assert.throws(() => cmd({ action: 'get', id }))
})
const { runner, invocation, decode } = require('../src/server/runner')
const sleep = require('node:timers/promises').setTimeout
async function wait(cmd, id) {
  for (let i = 0; i < 300; i++) {
    const r = cmd({ action: 'result', id })
    if (r.status !== 'running') return r
    await sleep(20)
  }
  assert.fail('run stuck')
}
test('real subprocess stdin, history, concurrency, timeout, cancel and missing executable', async (t) => {
  const { sql, home } = setup(t)
  const { command: cmd, close } = runner(sql)
  const { id } = cmd({
    action: 'create',
    data: {
      name: 'echo',
      command: process.execPath,
      args: ['-e', 'process.stdin.pipe(process.stdout)'],
      cwd: home,
    },
  })
  const run = (data) => cmd({ action: 'run', id, data })
  const one = run({ prompt: 'test $HOME' })
  assert.throws(() => run({ prompt: 'two' }), /并发/)
  assert.equal((await wait(cmd, one.id)).output, 'test $HOME')
  const two = await wait(cmd, run({ sessionId: one.sessionId, prompt: 'next' }).id)
  assert.equal(two.mode, 'rebuild')
  assert.match(two.output, /test \$HOME/)
  cmd({ action: 'update', id, data: { args: ['-e', 'setInterval(()=>{},1000)'], timeoutMs: 100 } })
  assert.equal((await wait(cmd, run({ prompt: 'timeout' }).id)).status, 'timeout')
  const job = run({ prompt: 'cancel' })
  cmd({ action: 'cancel', id: job.id })
  assert.equal((await wait(cmd, job.id)).status, 'cancelled')
  cmd({ action: 'update', id, data: { command: home + '/missing' } })
  assert.match((await wait(cmd, run({ prompt: 'missing' }).id)).error, /ENOENT/)
  await close()
})
test('native CLI protocol and resume arguments', () => {
  assert.deepEqual(
    decode(
      'codex',
      '{"type":"thread.started","thread_id":"123"}\n{"type":"item.completed","item":{"type":"agent_message","text":"ok"}}',
    ),
    { nativeId: '123', output: 'ok' },
  )
  assert.equal(decode('claude', '{"session_id":"456","result":"ok"}').nativeId, '456')
  assert.throws(() => decode('claude', '{"is_error":true}'))
  for (const type of ['codex', 'claude']) assert.ok(invocation({ type, args: [] }, '123').includes('123'))
})
test('resume stored native sessions and explicitly rebuild after a missing session', async (t) => {
  const { home, sql } = setup(t)
  const { command: cmd } = runner(sql)
  const command = home + '/agent'
  fs.writeFileSync(
    command,
    `#!/usr/bin/env node
 const input=require('node:fs').readFileSync(0,'utf8')
 const args=process.argv.slice(2)
 const claude=args.includes('-p')
 const resumed=args.includes(claude?'--resume':'resume')&&args.includes('abc')
 const output=resumed?'continued':input
 if(resumed&&input==='missing'){console.error('missing session');process.exit(1)}
 if(claude)console.log(JSON.stringify({session_id:'abc',result:output}))
 else{
 console.log(JSON.stringify({type:'thread.started',thread_id:'abc'}))
 console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:output}}))
 }
`,
    { mode: 0o700 },
  )
  for (const type of ['codex', 'claude']) {
    const { id } = cmd({ action: 'create', data: { name: type, type, command, cwd: home } })
    const run = (data) => wait(cmd, cmd({ action: 'run', id, data }).id)
    const { sessionId } = await run({ prompt: 'first' })
    assert.equal((await run({ sessionId, prompt: 'next' })).output, 'continued')
    assert.equal((await run({ sessionId, prompt: 'missing' })).status, 'failed')
    const recovered = await run({ sessionId, prompt: 'again', rebuild: true })
    assert.equal(recovered.mode, 'rebuild')
    assert.match(recovered.output, /first/)
    assert.doesNotMatch(recovered.output, /missing/)
  }
})

test('discovery saves both native agents without launching, duplicating or replacing user edits', (t) => {
  const { home, cmd } = setup(t)
  const old = process.env.PATH
  try {
    process.env.PATH = home
    for (const bin of ['claude', 'codex'])
      fs.writeFileSync(home + '/' + bin, '#!/bin/sh\necho unexpected > "' + home + '/launched"\n', {
        mode: 0o700,
      })
    const found = cmd({ action: 'discover' })
    assert.deepEqual(
      found.map((a) => a.type),
      ['codex', 'claude'],
    )
    const updated = cmd({
      action: 'update',
      id: found[0].id,
      data: { name: 'custom name', timeoutMs: 300000 },
    })
    assert.deepEqual(cmd({ action: 'discover' }), [updated, found[1]])
    assert.equal(fs.existsSync(home + '/launched'), false)
  } finally {
    process.env.PATH = old
  }
})

test('access levels map to Agent tool and sandbox flags', () => {
  const claude = (x) => invocation({ type: 'claude', args: [], ...x })
  const codex = (x) => invocation({ type: 'codex', args: [], ...x })
  assert.deepEqual(claude({}).slice(3, 5), ['--tools', ''])
  const read = claude({ access: 'read', dirs: ['/skill'] })
  assert.ok(read.includes('Read,Grep,Glob') && read.includes('/skill') && !read.includes('bypassPermissions'))
  const write = claude({ access: 'write', allowedTools: ['Bash(multica *)'] })
  assert.ok(write.includes('bypassPermissions') && write.some((x) => String(x).includes('guard-hook.js')) && !write.includes('dontAsk'))
  assert.equal(codex({ access: 'read' })[2], 'read-only')
  assert.equal(codex({ access: 'write' })[2], 'workspace-write')
})
