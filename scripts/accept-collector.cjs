'use strict'
// Optional local acceptance using the installed collector, never a real session directory.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const sleep = require('node:timers/promises').setTimeout
const script = path.resolve(
  process.argv[2] ||
    path.join(os.homedir(), '.agents/skills/fs-message-collector-agent/scripts/collect.py'),
)
fs.accessSync(script)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-collector-'))
const cli = (...args) =>
  JSON.parse(
    execFileSync(process.execPath, [path.resolve('bin/okloop.js'), '--home', home, ...args], {
      timeout: 10000,
    }),
  )
async function main() {
  const projects = path.join(home, '.claude/projects/demo')
  fs.mkdirSync(projects, { recursive: true })
  const archive = path.join(home, 'archive')
  cli('start', '--port', '0')
  const command =
    'env -i PATH="$PATH" HOME="$PWD" FS_AGENT_ARCHIVE_DIR="$PWD/archive" python3 -B \'' +
    script.replaceAll("'", "'\\''") +
    "' --only claude_code"
  const { id } = cli(
    'jobs',
    'create',
    '--json',
    JSON.stringify({ name: 'collector', command, cwd: home, intervalMs: 1500 }),
  ).data
  const cold = cli('jobs', 'run', id).data
  assert.equal(cold.status, 'succeeded')
  assert.ok(fs.existsSync(path.join(archive, 'cursor.json')))
  await sleep(100)
  fs.writeFileSync(
    path.join(projects, 'synthetic.jsonl'),
    JSON.stringify({
      timestamp: new Date().toISOString(),
      type: 'user',
      sessionId: 'synthetic',
      message: { role: 'user', content: 'okloop synthetic example' },
    }) + '\n',
  )
  cli('jobs', 'enable', id)
  for (let n = 0; n < 60; n++) {
    await sleep(200)
    const rows = cli('jobs', 'runs', id).data.filter(
      (r) => r.trigger === 'timer' && r.status === 'succeeded',
    )
    if (rows.length >= 2) {
      cli('jobs', 'disable', id)
      const files = fs.readdirSync(archive).filter((f) => f.endsWith('.jsonl'))
      assert.equal(files.length, 1)
      const events = fs
        .readFileSync(path.join(archive, files[0]), 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.equal(events.length, 1)
      assert.equal(events[0].text, 'okloop synthetic example')
      console.log('Collector OK: cold start, two timer runs, one archived event, isolated cursor')
      return
    }
  }
  throw Error('collector did not finish')
}
main().finally(() => {
  cli('stop')
  fs.rmSync(home, { recursive: true, force: true })
})
