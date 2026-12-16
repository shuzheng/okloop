const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { spawnSync } = require('node:child_process')
const model = require('../src/shared/model')

test('CLI uses SQLite across processes, rolls back failed batches and guards revisions', (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'okloop-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cli = (args, input, success = true) => {
    const p = spawnSync(
      process.execPath,
      [path.resolve(__dirname, '../bin/okloop.js'), ...args.split(' ')],
      {
        encoding: 'utf8',
        input: JSON.stringify(input),
        env: { ...process.env, OKLOOP_HOME: dir, NODE_NO_WARNINGS: '1' },
      },
    )
    assert.equal(p.status, success ? 0 : 1, p.stderr)
    const result = JSON.parse(success ? p.stdout : p.stderr)
    assert.equal(result.ok, success)
    return result
  }
  const source = { name: 'new source', path: '~/logs/*.jsonl' }
  cli('sources create --stdin --dry-run', source)
  const before = cli('sources list')
  assert.equal(before.data.length, 14)
  const { id } = cli('sources create --stdin --if-revision ' + before.revision, source).data
  assert.match(id, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/)
  cli('sources disable ' + id + ' --if-revision ' + before.revision, null, false)
  cli(
    'batch --stdin',
    [
      { resource: 'sources', action: 'disable', id },
      { resource: 'skills', action: 'create', data: {} },
    ],
    false,
  )
  assert.equal(cli('sources get ' + id).data.enabled, true)
  cli('sources delete ' + id, null, false)
  cli('sources delete ' + id + ' --yes')
  cli('sources get ' + id, null, false)
})
test('source order, scheduling, skill references, loop cursors and audit trail', () => {
  let db = model.seed()
  function act(resource, action, id, data) {
    const result = model.apply(db, [{ resource, action, id, data }])
    db = result.db
    return result.results[0]
  }
  const source = act('sources', 'create', null, { mode: 'push', name: 'test' })
  const job = act('schedules', 'create', null, {
    name: 'collect',
    sourceId: source.id,
    command: 'example',
  })
  act('schedules', 'update', job.id, { minutes: 9 })
  assert.ok(act('schedules', 'run', job.id).lastRun)
  const skill = act('skills', 'create', null, { name: 'example', path: '~/test' })
  const loop = act('loops', 'create', null, { name: 'demo', skillId: skill.id, sourceIds: [source.id] })
  assert.throws(() => act('skills', 'delete', skill.id))
  assert.throws(() => act('sources', 'delete', source.id))
  act('events', 'create', null, { name: 'one', sourceId: source.id })
  assert.equal(model.metrics(db)[0].backlog, 1)
  act('loops', 'run', loop.id)
  assert.equal(model.metrics(db)[0].backlog, 0)
  act('loops', 'update', loop.id, { sourceIds: [source.id, db.sources[1].id], pins: [source.id] })
  act('sources', 'delete', source.id)
  assert.deepEqual(db.loops[0].pins, [])
  assert.equal(db.schedules[0].enabled, false)
  assert.equal(db.logs[0].action, 'delete')
})
test('only the selected task is approved, direct status updates and duplicate approvals fail', () => {
  const db = model.seed(),
    tasks = db.tasks.filter((t) => t.status === 'waiting_hitl')
  const command = { resource: 'tasks', id: tasks[0].id, action: 'approve' }
  assert.throws(() => model.apply(db, [{ ...command, action: 'update', data: { status: 'pending' } }]))
  const updated = model.apply(db, [command]).db
  assert.equal(updated.tasks.find((t) => t.id === tasks[1].id).status, 'waiting_hitl')
  assert.throws(() => model.apply(updated, [command]))
  assert.equal(model.apply(updated, [{ ...command, action: 'run' }]).results[0].status, 'succeeded')
})
