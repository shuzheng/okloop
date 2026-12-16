const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const fixture = require('../scripts/core-fixture.cjs')
test('100k exact ids after forced rollback, resume and replay', async (t) => {
  const { home, create, call, sql } = fixture(t)
  const { id } = await create('receiver', { name: 'volume', root: home })
  const path = home + '/vol.jsonl'
  const lines = Array.from(
    { length: 100000 },
    (_, id) => JSON.stringify({ id, text: 'event ' + id }) + '\n',
  )
  fs.writeFileSync(path, lines.slice(0, 50000).join(''))
  const pull = () => call('receiver.pull', id)
  assert.equal((await pull()).added, 50000)
  fs.appendFileSync(path, lines.slice(50000).join(''))
  sql.exec(
    "CREATE TRIGGER halt BEFORE INSERT ON events WHEN new.source_event_id='50100' BEGIN SELECT RAISE(ABORT,'halt'); END",
  )
  assert.equal((await pull()).errors, 1)
  assert.equal(sql.prepare('select count(*) n from events').get().n, 50000)
  sql.exec('DROP TRIGGER halt')
  assert.equal((await pull()).added, 50000)
  fs.copyFileSync(path, home + '/copy.jsonl')
  assert.equal((await pull()).duplicates, 100000)
  let n = 0
  for (const row of sql.prepare('select source_event_id as id from events order by rowid').iterate())
    assert.equal(row.id, String(n++))
  assert.equal(n, 100000)
})
test('regex rotation, truncation, partial lines, cross-source search, five envelopes and otlp auth', async (t) => {
  const { home, create, call, core } = fixture(t)
  const path = home + '/a.log'
  const { id } = await create('receiver', {
    name: 'test',
    root: home,
    match: 'regex',
    pattern: '[.]log$',
  })
  const pull = () => call('receiver.pull', id)
  fs.writeFileSync(path, '{"messageId":"1","content":"demo 企信"}')
  assert.equal((await pull()).added, 0)
  fs.appendFileSync(path, '\ninvalid\n')
  assert.equal((await pull()).added, 1)
  assert.equal((await call('receiver.errors', id)).length, 1)
  fs.writeFileSync(path, '{"app":"电脑"}\n')
  assert.equal((await pull()).added, 1)
  fs.renameSync(path, path + '.old')
  fs.writeFileSync(
    path,
    '{"url":"https://example.org","title":"浏览器"}\n{"id":"abc","message":"gitlab"}\n{"sessionId":"s","text":"agent"}\n',
  )
  assert.equal((await pull()).added, 3)
  const p = await create('receiver', { name: 'otel', mode: 'push', format: 'otlp', enabled: true })
  const json = JSON.stringify({
    resourceLogs: [{ scopeLogs: [{ logRecords: [{ body: { stringValue: 'demo log' } }] }] }],
  })
  assert.throws(() => core.push(p.id, json, 'Bearer bad'))
  assert.equal(core.push(p.id, json, 'Bearer ' + p.token).added, 1)
  assert.equal((await call('receiver.events', null, { q: 'demo' })).length, 2)
  assert.equal((await call('receiver.events', null, { q: '企信' })).length, 1)
})
