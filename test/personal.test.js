const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
const fixture = require('../scripts/core-fixture.cjs')
test('personal directory creation, boundaries, preview, config and non-destructive removal', async (t) => {
  const { home, create, call } = fixture(t)
  const root = home + '/skill'
  const { id } = await create('personal', { name: 'demo', root, init: true })
  assert.equal(await call('personal.preview', id, { file: 'SKILL.md' }), '# demo\n')
  fs.symlinkSync(home, root + '/outside')
  await assert.rejects(call('personal.preview', id, { file: 'outside/data.db' }))
  await assert.rejects(call('personal.preview', id, { file: '../data.db' }))
  await assert.rejects(call('personal.update', id, { push: true }))
  assert.deepEqual((await call('personal.info', id)).files, ['SKILL.md'])
  await call('personal.delete', id)
  assert.ok(fs.existsSync(root + '/SKILL.md'))
})
