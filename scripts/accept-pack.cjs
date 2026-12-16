'use strict'
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-accept-'))
const prefix = path.join(temp, 'global')
const env = {
  ...process.env,
  OK_BIN: path.join(prefix, 'bin', 'okloop'),
  OKLOOP_HOME: path.join(temp, 'home'),
  PATH: path.join(prefix, 'bin') + path.delimiter + process.env.PATH,
}
const run = (file, args) => execFileSync(file, args, { env, cwd: temp, encoding: 'utf8', timeout: 30000 })
const cli = (...args) => JSON.parse(run('okloop', args))
let installed = false
try {
  const name = execFileSync('npm', ['pack', '--silent', '--pack-destination', temp], {
    encoding: 'utf8',
  }).trim()
  const pkg = path.join(temp, name)
  run('npm', [
    'install',
    '-g',
    '--prefix',
    prefix,
    '--offline',
    '--ignore-scripts',
    '--no-audit',
    '--no-fund',
    pkg,
  ])
  installed = true
  cli('init')
  const source = cli(
    'sources',
    'create',
    '--json',
    JSON.stringify({ name: 'pack-test', mode: 'push' }),
  ).data
  cli('settings', 'update', '--json', '{"port":0,"theme":"light"}')
  const first = cli('start')
  assert.equal(cli('start').pid, first.pid)
  cli('init')
  assert.equal(cli('status').pid, first.pid)
  const next = cli('restart')
  assert.notEqual(next.pid, first.pid)
  assert.equal(cli('sources', 'get', source.id).data.name, source.name)
  assert.equal(cli('settings', 'get').data.theme, 'light')
  cli('stop')
  assert.equal(cli('status').running, false)
  if (env.CHROMIUM_PATH)
    process.stdout.write(run(process.execPath, [path.resolve('scripts/browser.cjs')]))
  if (env.PACK_DEST) fs.copyFileSync(pkg, path.join(env.PACK_DEST, name))
  console.log(name, 'global installation and lifecycle OK')
} finally {
  if (installed) cli('stop')
  fs.rmSync(temp, { recursive: true, force: true })
}
