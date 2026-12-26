'use strict'
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { DatabaseSync } = require('node:sqlite')
const model = require('../shared/model')

function resolveHome(value) {
  return path.resolve(value || process.env.OKLOOP_HOME || path.join(os.homedir(), '.okloop'))
}

function migrate(sql) {
  sql.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; BEGIN IMMEDIATE')
  try {
    sql.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)',
    )
    const files = ['001.sql', '002.sql', '003.sql', '004.sql', '005.sql', '006.sql', '007.sql', '008.sql', '009.sql', '010.sql', '011.sql', '012.sql', '013.sql']
    const versions = sql.prepare('SELECT version FROM schema_migrations ORDER BY version').all()
    if (versions.length > files.length || versions.some((row, i) => row.version !== i + 1))
      throw Error('数据库版本不兼容，已停止迁移')
    for (let i = versions.length; i < files.length; i++) {
      sql.exec(fs.readFileSync(path.join(__dirname, 'migrations', files[i]), 'utf8'))
      sql.prepare('INSERT INTO schema_migrations VALUES(?,?)').run(i + 1, Date.now())
    }
    sql.exec('COMMIT')
  } catch (e) {
    sql.exec('ROLLBACK')
    throw e
  }
}

function open(home) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 })
  const sql = new DatabaseSync(path.join(home, 'data.db'))
  try {
    migrate(sql)
  } catch (e) {
    sql.close()
    throw e
  }
  const read = sql.prepare('SELECT body FROM workbench_preview WHERE id=1')
  if (!read.get())
    sql.prepare('INSERT OR IGNORE INTO workbench_preview VALUES(1,?)').run(JSON.stringify(model.seed()))
  const state = () => JSON.parse(read.get().body)
  function write(requests, revision, dry) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      const current = state()
      if (revision !== undefined && Number(revision) !== current.revision)
        throw Error('版本冲突，请刷新后重试')
      const { db, results } = model.apply(current, requests)
      if (!dry) sql.prepare('UPDATE workbench_preview SET body=? WHERE id=1').run(JSON.stringify(db))
      sql.exec('COMMIT')
      return { revision: dry ? current.revision : db.revision, results }
    } catch (e) {
      sql.exec('ROLLBACK')
      throw e
    }
  }
  function settings() {
    const { port, theme, rotation } = sql
      .prepare('SELECT port,theme,rotation FROM system_settings WHERE id=1')
      .get()
    return { port, theme, rotation: Boolean(rotation) }
  }
  function configure(data, dry = false) {
    sql.exec('BEGIN IMMEDIATE')
    try {
      const next = { ...settings(), ...data }
      if (
        !data ||
        typeof data !== 'object' ||
        Array.isArray(data) ||
        Object.keys(data).some((k) => !['port', 'theme', 'rotation'].includes(k)) ||
        !Number.isInteger(next.port) ||
        next.port < 0 ||
        next.port > 65535 ||
        !['dark', 'light'].includes(next.theme) ||
        typeof next.rotation !== 'boolean'
      )
        throw Error('系统设置无效')
      if (!dry)
        sql
          .prepare('UPDATE system_settings SET port=?,theme=?,rotation=? WHERE id=1')
          .run(next.port, next.theme, +next.rotation)
      sql.exec('COMMIT')
      return next
    } catch (e) {
      sql.exec('ROLLBACK')
      throw e
    }
  }
  return { sql, state, write, settings, configure, close: () => sql.close() }
}
function pruneHistory(sql, { maxAgeMs = 14 * 86400 * 1000, maxRows = 1000, now = Date.now() } = {}) {
  const cutoff = now - maxAgeMs
  const agentRuns = sql
    .prepare(
      `DELETE FROM agent_runs
       WHERE status != 'running'
         AND (
           CAST(json_extract(body, '$.startedAt') AS INTEGER) < ?
           OR rowid NOT IN (SELECT rowid FROM agent_runs ORDER BY rowid DESC LIMIT ?)
         )`,
    )
    .run(cutoff, maxRows).changes
  const jobRuns = sql
    .prepare(
      `DELETE FROM job_runs
       WHERE status != 'running' AND retry_at IS NULL
         AND (
           CAST(json_extract(body, '$.startedAt') AS INTEGER) < ?
           OR rowid NOT IN (SELECT rowid FROM job_runs ORDER BY rowid DESC LIMIT ?)
         )`,
    )
    .run(cutoff, maxRows).changes
  return { agentRuns, jobRuns }
}
module.exports = { open, resolveHome, pruneHistory }
