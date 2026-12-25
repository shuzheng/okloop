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

test('JSONL retries an equal-length repair before an unchanged 256-byte tail', async (t) => {
  const { home, create, call, sql } = fixture(t)
  const { id } = await create('receiver', { name: 'repair', root: home })
  const file = home + '/repair.jsonl'
  const prefix = '{"id":"前缀"}\r\n\n'
  const suffix = JSON.stringify({ id: 'tail', text: 'x'.repeat(300) }) + '\n'
  const write = (separator) =>
    fs.writeFileSync(file, prefix + '{"id"' + separator + '"fixed"}\n' + suffix)
  const cursor = async () => (await call('receiver.cursors', id))[0].byte_offset
  write('=')
  assert.equal((await call('receiver.pull', id)).invalid, 1)
  assert.equal(await cursor(), Buffer.byteLength(prefix))
  write(':')
  assert.equal((await call('receiver.pull', id)).added, 2)
  assert.equal(await cursor(), fs.statSync(file).size)
  assert.equal(sql.prepare("SELECT count(*) n FROM events WHERE source_event_id='fixed'").get().n, 1)
  assert.equal((await call('receiver.pull', id)).added, 0)
})

test('large imports yield to edits, coalesce pulls and resume from committed records', async (t) => {
  const { home, call, create, sql } = fixture(t)
  const { id } = await create('receiver', { name: 'first', root: home, enabled: true })
  const lines = Array.from({ length: 5000 }, (_, id) => JSON.stringify({ id, text: '事件' + id }) + '\n')
  fs.writeFileSync(home + '/data.jsonl', lines.join(''))
  const pull = () => call('receiver.pull', id)
  const first = pull(),
    concurrent = pull()
  await new Promise((resolve) => setImmediate(resolve))
  const count = sql.prepare('SELECT count(*) n FROM events').get().n
  assert.ok(count > 0 && count < lines.length)
  await call('receiver.update', id, { name: 'edited', enabled: false })
  assert.equal((await first).added, count)
  assert.deepEqual(await first, await concurrent)
  assert.equal(
    (await call('receiver.cursors', id))[0].byte_offset,
    Buffer.byteLength(lines.slice(0, count).join('')),
  )
  assert.deepEqual(await pull(), { added: lines.length - count, duplicates: 0, errors: 0, invalid: 0 })
})

test('eventDelete removes rows, search hits and task links', async (t) => {
  const fixture = require('../scripts/core-fixture.cjs')
  const { call, create, sql, core } = fixture(t)
  const source = await create('receiver', { name: 'purge', mode: 'push', enabled: true })
  const first = core.push(
    source.id,
    JSON.stringify({ id: 'keep-1', title: '保留', text: 'still here' }),
    'Bearer ' + source.token,
  )
  const second = core.push(
    source.id,
    JSON.stringify({ id: 'drop-1', title: '待删', text: 'remove me' }),
    'Bearer ' + source.token,
  )
  assert.equal(first.added, 1)
  assert.equal(second.added, 1)
  const doomed = sql.prepare("SELECT id FROM events WHERE source_event_id='drop-1'").get()
  const kept = sql.prepare("SELECT id FROM events WHERE source_event_id='keep-1'").get()
  const taskId = 'task-link'
  sql.prepare(
    "INSERT INTO loops(id,name,prompt,created_at,updated_at) VALUES('loop-1','demo','',0,0)",
  ).run()
  sql.prepare(
    "INSERT INTO tasks(id,loop_id,event_id,skill,content,status,created_at,updated_at,task_key) VALUES(?,?,?,?,?,?,?,?,?)",
  ).run(taskId, 'loop-1', doomed.id, 'demo', 'linked', 'pending', 0, 0, 'k1')
  sql.prepare('INSERT INTO task_events VALUES(?,?)').run(taskId, doomed.id)
  assert.deepEqual(await call('receiver.eventDelete', doomed.id), { id: doomed.id })
  assert.equal(sql.prepare('SELECT count(*) n FROM events WHERE id=?').get(doomed.id).n, 0)
  assert.equal(sql.prepare('SELECT count(*) n FROM task_events WHERE event_id=?').get(doomed.id).n, 0)
  assert.equal(sql.prepare('SELECT event_id FROM tasks WHERE id=?').get(taskId).event_id, null)
  assert.equal((await call('receiver.events', null, { q: 'remove me' })).length, 0)
  assert.equal((await call('receiver.events', null, { q: 'still here' }))[0].id, kept.id)
  await assert.rejects(() => call('receiver.eventDelete', doomed.id), /事件不存在/)
})

test('qixin envelopes keep raw JSON and use message time and text', () => {
  const { normalize } = require('../src/server/receiver')
  const raw = {
    queriedAt: '2026-12-18 20:50:13.820',
    sessionName: '',
    messageId: 406784767,
    content: '我会扫整个idp项目的所有MR',
    messageTimeReadable: '2026-12-17 16:34:46.541',
    messageType: 'T',
  }
  const [, type, id, title, content, , at, json] = normalize(raw)
  assert.equal(type, 'message')
  assert.equal(id, '406784767')
  assert.equal(title, raw.content)
  assert.equal(content, raw.content)
  assert.equal(at, Date.parse(raw.messageTimeReadable))
  assert.deepEqual(JSON.parse(json), raw)
})

test('eventTypes lists distinct types by source and receiver.events filters by multiple types', async (t) => {
  const { call, core } = fixture(t)
  const qixin = await call('receiver.create', null, { name: 'qixin', mode: 'push', format: 'json', enabled: true })
  const gitlab = await call('receiver.create', null, { name: 'gitlab', mode: 'push', format: 'json', enabled: true })
  const push = (s, body) => core.push(s.id, JSON.stringify(body), 'Bearer ' + s.token)
  push(qixin, { id: 'q1', kind: 'im', text: 'hello' })
  push(qixin, { id: 'q2', kind: 'im', text: 'world' })
  push(qixin, { id: 'q3', kind: 'feed', text: 'post' })
  push(gitlab, { id: 'g1', kind: 'mr', text: 'merge' })

  assert.deepEqual(
    (await call('receiver.eventTypes', qixin.id)).map((r) => ({ ...r })),
    [
      { type: 'im', count: 2 },
      { type: 'feed', count: 1 },
    ],
  )
  assert.deepEqual(
    (await call('receiver.eventTypes')).map((r) => ({ ...r })),
    [
      { type: 'im', count: 2 },
      { type: 'feed', count: 1 },
      { type: 'mr', count: 1 },
    ],
  )
  const multi = await call('receiver.events', null, { sourceId: qixin.id, types: ['im', 'feed'] })
  assert.equal(multi.length, 3)
  const multiSources = await call('receiver.events', null, { sourceIds: [qixin.id, gitlab.id], types: ['feed', 'mr'] })
  assert.equal(multiSources.length, 2)
  assert.deepEqual(
    (await call('receiver.eventTypes', null, { sourceIds: [gitlab.id] })).map((r) => ({ ...r })),
    [{ type: 'mr', count: 1 }],
  )
  const onlyFeed = await call('receiver.events', null, { sourceId: qixin.id, types: ['feed'] })
  assert.equal(onlyFeed.length, 1)
  assert.equal(onlyFeed[0].event_type, 'feed')
  const emptyTypes = await call('receiver.events', null, { sourceId: qixin.id, types: [] })
  assert.equal(emptyTypes.length, 3)
})
