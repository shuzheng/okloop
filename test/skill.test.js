const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const dir = path.join(__dirname, '..', 'skills', 'okloop')

test('bundled okloop skill is published and well formed', () => {
  const pkg = require('../package.json')
  assert.ok(pkg.files.includes('skills'))
  const md = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')
  assert.match(md, /^---\nname: okloop\ndescription: .+\n/)
  assert.match(md, /\$\{HERMES_SKILL_DIR\}\/scripts\/okloop_report\.py/)
  assert.doesNotMatch(md, /\/Users\/|\.hermes\/profiles/)
})

test('okloop_report.py finds the CLI next to itself', { skip: spawnSync('python3', ['--version']).status !== 0 }, () => {
  const script = path.join(dir, 'scripts', 'okloop_report.py')
  const env = { ...process.env }
  delete env.OKLOOP_BIN
  const code = 'import importlib.util,sys;s=importlib.util.spec_from_file_location("r",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m);print(m.OKLOOP)'
  const r = spawnSync('python3', ['-c', code, script], { env, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  assert.equal(r.stdout.trim(), path.resolve(__dirname, '..', 'bin', 'okloop.js'))
})
