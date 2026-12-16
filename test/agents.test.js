const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { open } = require('../lib/store')
const { registry, detect } = require('../lib/agents')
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
