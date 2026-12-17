#!/usr/bin/env node
'use strict'
/**
 * v1.0.0 release acceptance.
 * Budgets: soak 90s, unit tests <30s, pack+install <60s,
 * ingest 1000 events <15s. Environment: macOS/Linux, Node >=22.13.
 */
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: sleep } = require('node:timers/promises')
const { DatabaseSync } = require('node:sqlite')
const { open } = require('../src/server/store')

const root = path.resolve(__dirname, '..')
const report = {
  env: {
    platform: process.platform,
    node: process.version,
    cwd: root,
  },
  budgets: {
    soakMs: 90000,
    unitTestMs: 30000,
    packMs: 60000,
    ingestMs: 15000,
  },
  measured: {},
  checks: [],
}

function pass(name, detail) {
  report.checks.push({ name, ok: true, detail })
  console.log('OK', name + (detail ? ': ' + detail : ''))
}

function run(file, args, opts = {}) {
  return execFileSync(file, args, {
    cwd: opts.cwd || root,
    env: opts.env || process.env,
    encoding: 'utf8',
    timeout: opts.timeout || 120000,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

function cli(home, bin, ...args) {
  return JSON.parse(
    run(bin, ['--home', home, ...args], {
      env: { ...process.env, PATH: path.dirname(bin) + path.delimiter + process.env.PATH },
    }),
  )
}

async function migrationChecks() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-migrate-'))
  try {
    const file = path.join(home, 'data.db')
    let db = new DatabaseSync(file)
    db.exec('CREATE TABLE workbench_preview(id INTEGER PRIMARY KEY, body TEXT NOT NULL)')
    db.prepare('INSERT INTO workbench_preview VALUES(1,?)').run(
      JSON.stringify({ revision: 1, sources: [], loops: [], agents: [], skills: [], tasks: [], events: [] }),
    )
    db.close()
    let store = open(home)
    assert.equal(store.sql.prepare('SELECT count(*) n FROM schema_migrations').get().n, 10)
    store.close()
    db = new DatabaseSync(file)
    db.exec('INSERT INTO schema_migrations VALUES(99,0)')
    db.close()
    assert.throws(() => open(home), /不兼容/)

    const broken = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-broken-'))
    try {
      db = new DatabaseSync(path.join(broken, 'data.db'))
      db.exec('CREATE TABLE system_settings(bad TEXT)')
      db.close()
      assert.throws(() => open(broken))
      db = new DatabaseSync(path.join(broken, 'data.db'))
      assert.equal(
        db
          .prepare("SELECT count(*) n FROM sqlite_master WHERE name IN ('schema_migrations','loops')")
          .get().n,
        0,
      )
      db.close()
      pass('migration-upgrade-and-rollback', 'preview upgrade to 10; incompatible/broken roll back')
    } finally {
      fs.rmSync(broken, { recursive: true, force: true })
    }
  } finally {
    fs.rmSync(home, { recursive: true, force: true })
  }
}

async function unitTests() {
  const started = Date.now()
  run(process.execPath, ['--test'], { timeout: report.budgets.unitTestMs + 15000 })
  const ms = Date.now() - started
  report.measured.unitTestMs = ms
  assert.ok(ms < report.budgets.unitTestMs, 'unit tests exceeded budget: ' + ms + 'ms')
  pass('unit-tests', ms + 'ms')
}

async function packLifecycle() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'okloop-pack-'))
  const prefix = path.join(temp, 'global')
  const home = path.join(temp, 'home')
  const backup = path.join(temp, 'backup')
  const archive = path.join(temp, 'archive')
  fs.mkdirSync(archive)
  let bin
  try {
    const packStarted = Date.now()
    const [{ filename: name, files }] = JSON.parse(
      run('npm', ['pack', '--json', '--pack-destination', temp]),
    )
    const paths = new Set(files.map((file) => file.path))
    for (const file of [
      'README.md',
      'README_en.md',
      'LICENSE',
      'bin/okloop.js',
      'src/cli.js',
      'docs/OPERATIONS_GUIDE.md',
      'docs/CHANGELOG.md',
      'docs/milestones/v1.0.0.md',
    ])
      assert.ok(paths.has(file), 'missing package file: ' + file)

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
    bin = path.join(prefix, 'bin', 'okloop')
    assert.ok(fs.existsSync(bin))
    report.measured.packMs = Date.now() - packStarted
    assert.ok(
      report.measured.packMs < report.budgets.packMs,
      'pack/install exceeded budget: ' + report.measured.packMs + 'ms',
    )
    pass('pack-install', name + ' in ' + report.measured.packMs + 'ms')

    cli(home, bin, 'init')
    const settings = cli(home, bin, 'settings', 'update', '--json', '{"port":0,"theme":"light"}').data
    assert.equal(settings.theme, 'light')

    const first = cli(home, bin, 'start')
    assert.equal(cli(home, bin, 'start').pid, first.pid)

    const source = cli(
      home,
      bin,
      'core',
      'receiver.create',
      '--json',
      JSON.stringify({
        name: 'release-source',
        mode: 'pull',
        format: 'jsonl',
        root: archive,
        pattern: 'events-*.jsonl',
        match: 'glob',
        intervalMs: 2000,
        enabled: true,
        order: 1,
      }),
    ).data

    const skillRoot = path.join(home, 'skill')
    const skill = cli(
      home,
      bin,
      'core',
      'personal.create',
      '--json',
      JSON.stringify({ name: 'release-skill', root: skillRoot, init: true }),
    ).data

    const agentProgram =
      "const p=JSON.parse(require('fs').readFileSync(0,'utf8').split('当前请求\\n').at(-1));" +
      "console.log(JSON.stringify(p.stage==='analyze'?{decisions:[{action:'IGNORE',eventIds:p.events.map(e=>e.id),reason:'release'}]}:{lessons:[]}))"
    const agent = cli(
      home,
      bin,
      'agents',
      'create',
      '--json',
      JSON.stringify({
        name: 'release-agent',
        command: process.execPath,
        args: ['-e', agentProgram],
        cwd: home,
        timeoutMs: 15000,
      }),
    ).data

    const loop = cli(
      home,
      bin,
      'core',
      'flow.create',
      '--json',
      JSON.stringify({
        name: 'release-loop',
        sourceIds: [source.id],
        skillId: skill.id,
        analyzeAgent: agent.id,
        executeAgent: agent.id,
        evolveAgent: agent.id,
        batch: 50,
        analyzeMs: 3000,
        executeMs: 0,
        evolveMs: 0,
        enabled: true,
        requireApproval: false,
      }),
    ).data

    const lines = []
    for (let i = 0; i < 1000; i++)
      lines.push(JSON.stringify({ id: 'evt-' + i, text: 'release event ' + i, ts: Date.now() + i }))
    fs.writeFileSync(path.join(archive, 'events-2026-12-17.jsonl'), lines.join('\n') + '\n')

    const ingestStarted = Date.now()
    let added = 0
    for (let i = 0; i < 40; i++) {
      const pull = cli(home, bin, 'core', 'receiver.pull', source.id).data
      added += pull.added || 0
      if (added >= 1000) break
      await sleep(100)
    }
    const ingestMs = Date.now() - ingestStarted
    report.measured.ingestMs = ingestMs
    assert.equal(added, 1000)
    assert.ok(ingestMs < report.budgets.ingestMs, 'ingest exceeded budget: ' + ingestMs + 'ms')
    pass('ingest-1000', added + ' events in ' + ingestMs + 'ms')

    const heartbeat = path.join(home, 'heartbeat.log')
    const job = cli(
      home,
      bin,
      'jobs',
      'create',
      '--json',
      JSON.stringify({
        name: 'soak-heartbeat',
        kind: 'shell',
        command: 'date +%s >> "' + heartbeat + '"',
        cwd: home,
        intervalMs: 2000,
      }),
    ).data
    cli(home, bin, 'jobs', 'enable', job.id)

    const soakStarted = Date.now()
    while (Date.now() - soakStarted < report.budgets.soakMs) {
      const status = cli(home, bin, 'status')
      assert.equal(status.running, true)
      assert.equal(status.pid, first.pid)
      await sleep(5000)
    }
    report.measured.soakMs = Date.now() - soakStarted
    const beats = fs.existsSync(heartbeat)
      ? fs.readFileSync(heartbeat, 'utf8').trim().split('\n').filter(Boolean).length
      : 0
    assert.ok(beats >= 20, 'soak heartbeat too low: ' + beats)
    const runs = cli(home, bin, 'jobs', 'runs', job.id).data.filter((r) => r.status === 'succeeded')
    assert.ok(runs.length >= 20, 'soak job successes too low: ' + runs.length)
    pass('continuous-soak', report.measured.soakMs + 'ms, heartbeats=' + beats + ', jobs=' + runs.length)

    const analyzed = cli(home, bin, 'core', 'flow.analyze', loop.id).data
    assert.ok(analyzed.decisions || analyzed.skipped !== undefined)
    const overview = cli(home, bin, 'core', 'monitor.overview').data
    assert.ok(overview.events >= 1000)

    cli(home, bin, 'stop')
    assert.equal(cli(home, bin, 'status').running, false)
    fs.cpSync(home, backup, { recursive: true })
    fs.rmSync(home, { recursive: true, force: true })
    fs.cpSync(backup, home, { recursive: true })
    cli(home, bin, 'start')
    assert.equal(cli(home, bin, 'settings', 'get').data.theme, 'light')
    assert.equal(
      cli(home, bin, 'core', 'receiver.list').data.find((s) => s.id === source.id).name,
      source.name,
    )
    assert.ok(cli(home, bin, 'core', 'monitor.overview').data.events >= 1000)
    cli(home, bin, 'stop')
    pass('backup-restore', 'home copy restore kept settings, source and events')

    run('npm', ['uninstall', '-g', '--prefix', prefix, '@shuzheng/okloop', '--no-audit', '--no-fund'])
    assert.equal(fs.existsSync(bin), false)
    pass('fresh-install-uninstall', name)
  } finally {
    try {
      if (bin && fs.existsSync(bin)) cli(home, bin, 'stop')
    } catch {}
    fs.rmSync(temp, { recursive: true, force: true })
  }
}

async function main() {
  await migrationChecks()
  await unitTests()
  await packLifecycle()
  const out = path.join(root, 'docs/milestones/v1.0.0-evidence.json')
  fs.writeFileSync(out, JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify({ ok: true, evidence: out, measured: report.measured }, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
