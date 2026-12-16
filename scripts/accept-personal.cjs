const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
const fixture = require('./core-fixture.cjs')
test('two installed agents follow a synthetic rule from the same private skill copy', async (t) => {
  const { home, create, call, agents } = fixture(t)
  const src = process.argv[2] || path.join(require('node:os').homedir(), 'git/gitlab/shuzheng-skill')
  const root = home + '/copy'
  fs.cpSync(src, root, {
    recursive: true,
    filter: (p) => path.basename(p) !== '.git' && !fs.lstatSync(p).isSymbolicLink(),
  })
  const git = (...args) => require('node:child_process').execFileSync('git', ['-C', root, ...args])
  git('init', '-q')
  git('add', 'SKILL.md')
  git(
    '-c',
    'user.name=fixture',
    '-c',
    'user.email=test@localhost',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'fixture',
  )
  const { id } = await create('personal', { name: 'copy', root })
  const rule = crypto.randomUUID().slice(0, 8)
  const file = 'references/test-' + rule + '.md'
  fs.writeFileSync(path.join(root, file), 'Reply exactly ' + rule + '. No tools.', { flag: 'wx' })
  const info = await call('personal.info', id)
  assert.match(info.history, /fixture/)
  assert.match(info.status, /references/)
  const cwd = home + '/empty'
  fs.mkdirSync(cwd)
  const profiles = agents.command({ action: 'detect' })
  assert.equal(profiles.length, 2)
  for (const a of profiles) {
    const agentId = agents.command({ action: 'create', data: { ...a, cwd, timeoutMs: 90000 } }).id
    const result = await call('personal.test', id, { file, agentId })
    console.log(a.type, result.status, result.durationMs, result.output?.trim() === rule)
    assert.equal(result.output?.trim(), rule)
  }
})
