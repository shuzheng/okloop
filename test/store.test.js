const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const { open } = require('../src/server/store')
const { seed } = require('../src/shared/model')

function fixture(t) {
  const home = fs.mkdtempSync(path.join(tmpdir(), 'okloop-db-'))
  t.after(() => fs.rmSync(home, { recursive: true, force: true }))
  return [home, path.join(home, 'data.db')]
}
test('old preview survives migrations and repeated initialization', (t) => {
  const [home, file] = fixture(t)
  let db = new DatabaseSync(file)
  const old = seed()
  db.exec('CREATE TABLE workbench_preview(id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
  db.prepare('INSERT INTO workbench_preview VALUES(1,?)').run(JSON.stringify(old))
  db.close()
  let store = open(home)
  assert.deepEqual(store.state(), old)
  store.configure({ port: 0, theme: 'light' })
  assert.throws(() => store.configure({ port: -1 }))
  store.close()
  store = open(home)
  assert.deepEqual(store.settings(), { port: 0, theme: 'light', rotation: true })
  store.close()
  db = new DatabaseSync(file)
  assert.equal(db.prepare('select count(*) n from schema_migrations').get().n, 13)
  assert.equal(db.prepare('pragma journal_mode').get().journal_mode, 'wal')
  db.exec('INSERT INTO schema_migrations VALUES(99,0)')
  db.close()
  assert.throws(() => open(home), /不兼容/)
})
test('broken migration rolls back schema and version', (t) => {
  const [home, file] = fixture(t)
  let db = new DatabaseSync(file)
  db.exec('CREATE TABLE system_settings(bad TEXT)')
  db.close()
  assert.throws(() => open(home))
  db = new DatabaseSync(file)
  assert.equal(
    db.prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('schema_migrations','loops')").get()
      .n,
    0,
  )
  db.close()
})
test('--home overrides OKLOOP_HOME without writing to the default location', (t) => {
  const [home] = fixture(t)
  const child = require('node:child_process')
  for (const args of [['--home', home], []]) {
    child.execFileSync(process.execPath, [path.resolve(__dirname, '../bin/okloop.js'), 'init', ...args], {
      env: { ...process.env, OKLOOP_HOME: path.join(home, 'env') },
    })
    assert.ok(fs.existsSync(path.join(home, ...(args.length ? [] : ['env']), 'data.db')))
  }
})
