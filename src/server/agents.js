'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { ulid } = require('../shared/model')

function detect(search = process.env.PATH || '') {
  const found = []
  for (const [type, name] of [
    ['codex', 'Codex'],
    ['claude', 'Claude Code'],
  ]) {
    for (const dir of search.split(path.delimiter).filter((d) => path.isAbsolute(d))) {
      const command = path.join(dir, type)
      try {
        fs.accessSync(command, fs.constants.X_OK)
        if (!fs.statSync(command).isFile()) continue
        found.push({ name, type, command })
        break
      } catch {}
    }
  }
  return found
}

function validate(data, previous) {
  const defaults = {
    name: '',
    type: 'custom',
    command: '',
    args: [],
    cwd: require('node:os').homedir(),
    timeoutMs: 120000,
    concurrency: 1,
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).some((k) => !Object.hasOwn(defaults, k))
  )
    throw Error('Agent 配置字段无效')
  const c = { ...defaults, ...previous, ...data }
  const clean = (s) => typeof s === 'string' && !s.includes('\0') && s.length <= 8192
  if (
    !['codex', 'claude', 'custom'].includes(c.type) ||
    !clean(c.name) ||
    !c.name.trim() ||
    !clean(c.command) ||
    !c.command.trim()
  )
    throw Error('请填写 Agent 名称、类型和命令')
  if (!Array.isArray(c.args) || c.args.length > 128 || !c.args.every(clean))
    throw Error('参数必须是字符串数组')
  if (
    !clean(c.cwd) ||
    !path.isAbsolute(c.cwd) ||
    !fs.statSync(c.cwd, { throwIfNoEntry: false })?.isDirectory()
  )
    throw Error('工作目录必须是已存在的绝对路径')
  if (
    !Number.isInteger(c.timeoutMs) ||
    c.timeoutMs < 1 ||
    c.timeoutMs > 3600000 ||
    !Number.isInteger(c.concurrency) ||
    c.concurrency < 1 ||
    c.concurrency > 32
  )
    throw Error('超时须为 1–3600000 毫秒，并发数须为 1–32')
  return { ...c, id: previous?.id || ulid() }
}

function registry(sql) {
  function get(id) {
    const row = sql.prepare('SELECT config FROM agents WHERE id=?').get(id)
    if (!row) throw Error('Agent 不存在')
    return JSON.parse(row.config)
  }
  return function command({ action, id, data, dry }) {
    if (action === 'detect') return detect()
    if (action === 'discover') {
      const saved = command({ action: 'list' })
      for (const profile of detect()) {
        // Keep edited profiles and custom wrappers. Detection never executes an agent.
        if (saved.some((a) => a.type === profile.type || a.command === profile.command)) continue
        saved.push(command({ action: 'create', data: profile, dry }))
      }
      return saved
    }
    if (action === 'list')
      return sql
        .prepare('SELECT config FROM agents ORDER BY rowid')
        .all()
        .map((r) => JSON.parse(r.config))
    const old = action === 'create' ? null : get(id)
    if (action === 'get') return old
    if (sql.prepare("SELECT 1 FROM agent_runs WHERE agent_id=? AND status='running'").get(id || ''))
      throw Error('Agent 正在运行')
    if (action === 'delete') {
      if (sql.prepare('SELECT 1 FROM jobs WHERE agent_id=?').get(id))
        throw Error('请先解除定时任务与 Agent 的关联')
      if (!dry) sql.prepare('DELETE FROM agents WHERE id=?').run(id)
      return { id }
    }
    if (!['create', 'update'].includes(action)) throw Error('未知 Agent 操作')
    const config = validate(data, old)
    if (!dry)
      sql
        .prepare(
          action === 'create'
            ? 'INSERT INTO agents(config,id) VALUES (?,?)'
            : 'UPDATE agents SET config=? WHERE id=?',
        )
        .run(JSON.stringify(config), config.id)
    return config
  }
}
module.exports = { registry, detect }
