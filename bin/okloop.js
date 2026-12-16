#!/usr/bin/env node
'use strict'
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http')
const model = require('../docs/model.js')
const args = process.argv.slice(2)
const output = (value) => console.log(JSON.stringify(value))
function option(key, flag = false) {
  const i = args.indexOf('--' + key)
  if (i < 0) return
  if (!flag && (!args[i + 1] || args[i + 1].startsWith('--'))) throw Error('缺少参数 --' + key)
  return flag ? !!args.splice(i, 1) : args.splice(i, 2)[1]
}
function parse(body) {
  try {
    return JSON.parse(body)
  } catch {
    throw Error('JSON 无效')
  }
}
function open() {
  const { DatabaseSync } = require('node:sqlite')
  const home = process.env.OKLOOP_HOME || path.join(os.homedir(), '.okloop')
  fs.mkdirSync(home, { recursive: true, mode: 0o700 })
  const sql = new DatabaseSync(path.join(home, 'data.db'))
  sql.exec(
    'PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workbench_preview(id INTEGER PRIMARY KEY, body TEXT NOT NULL)',
  )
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
  return { state, write }
}
function serve(store, port) {
  let latest = null
  const assets = { '/': 'workbench.html', '/model.js': 'model.js', '/management.js': 'management.js' }
  const server = http.createServer(async (req, res) => {
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.headers.host !== '127.0.0.1:' + server.address().port)
      return send(403, { error: 'invalid host' })
    try {
      if (req.method === 'GET' && Object.hasOwn(assets, req.url)) {
        res.setHeader(
          'Content-Type',
          req.url === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
        )
        return res.end(fs.readFileSync(path.join(__dirname, '../docs', assets[req.url])))
      }
      if (req.method === 'GET' && req.url === '/api/revision')
        return send(200, { revision: store.state().revision })
      if (req.url === '/api/live' && req.method === 'GET') {
        if (!latest || latest.revision !== store.state().revision)
          return send(404, { error: '暂无预览快照，使用 snapshot 读取持久化数据' })
        return send(200, latest)
      }
      if (!['/api/state', '/api/live'].includes(req.url)) return send(404, { error: 'not found' })
      if (req.method === 'GET') return send(200, store.state())
      if (
        req.method !== 'POST' ||
        req.headers.origin !== 'http://' + req.headers.host ||
        req.headers['content-type'] !== 'application/json'
      )
        return send(403, { error: 'invalid origin or content type' })
      let raw = ''
      req.setEncoding('utf8')
      for await (const chunk of req) {
        raw += chunk
        if (raw.length > 1000000) throw Error('请求过大')
      }
      if (req.url === '/api/live') {
        const { revision, loops } = parse(raw)
        latest = { revision, loops, capturedAt: new Date().toISOString() }
        return send(200, { ok: true })
      }
      const { requests, revision } = parse(raw)
      if (!Number.isInteger(revision)) throw Error('缺少版本')
      send(200, store.write(requests, revision))
    } catch (e) {
      send(400, { error: e.message })
    }
  })
  server.on('error', fail)
  server.listen(+port, '127.0.0.1', () =>
    output({ ok: true, url: 'http://127.0.0.1:' + server.address().port, simulation: true }),
  )
}
async function main() {
  const help = option('help', true),
    dry = option('dry-run', true),
    yes = option('yes', true),
    stdin = option('stdin', true)
  const json = option('json'),
    revision = option('if-revision'),
    port = option('port'),
    filter = option('where')
  const limit = option('limit'),
    offset = option('offset')
  const [key, action, id, ...extra] = args
  if (help || !key || ['help', 'schema'].includes(key))
    return output({
      ok: true,
      commands: [
        'init',
        'start [--port 3210]',
        'status',
        'snapshot',
        'live [--port 3210]',
        'schema',
        'RESOURCE list [--where JSON] [--limit N] [--offset N]',
        'RESOURCE get ID',
        'RESOURCE create --json JSON',
        'RESOURCE update ID --json JSON',
        'RESOURCE delete ID --yes',
        'RESOURCE ACTION ID',
        'batch --stdin',
      ],
      options: ['--stdin instead of --json', '--dry-run', '--if-revision N', '--yes for delete'],
      ...model.schema,
    })
  if (
    extra.length ||
    (['status', 'init', 'start', 'snapshot', 'batch'].includes(key) && action) ||
    (['create', 'list'].includes(action) && id)
  )
    throw Error('多余参数')
  if (key === 'live') {
    if (port && !/^\d+$/.test(port)) throw Error('无效端口')
    const response = await fetch('http://127.0.0.1:' + (port || 3210) + '/api/live', {
      redirect: 'error',
      signal: AbortSignal.timeout(3000),
    })
    const data = await response.json()
    if (!response.ok) throw Error(data.error)
    return output({ ok: true, simulation: true, data })
  }
  if ((limit !== undefined || offset !== undefined) && action !== 'list') throw Error('仅 list 支持分页')
  const store = open()
  if (key === 'start') return serve(store, port ?? 3210)
  const state = store.state()
  const reply = (data) => output({ ok: true, simulation: true, revision: state.revision, data })
  if (key === 'snapshot') return reply({ ...state, metrics: model.metrics(state) })
  if (['status', 'init'].includes(key)) return reply(model.metrics(state))
  if (key !== 'batch' && !Object.hasOwn(model.schema.actions, key))
    throw Error('未知命令，使用 okloop schema')
  if (action === 'list' || action === 'get') {
    if (port || stdin || json || dry || yes || revision || (action === 'get' && filter))
      throw Error('参数冲突')
    const list = key === 'metrics' ? model.metrics(state) : state[key]
    if (!list) throw Error('未知资源')
    if (action === 'get') {
      const row = list.find((x) => x.id === id)
      if (!row) throw Error('记录不存在')
      return reply(row)
    }
    const where = parse(filter || '{}')
    if (!where || Array.isArray(where) || typeof where !== 'object') throw Error('where 需要 JSON 对象')
    const start = Number(offset ?? 0),
      size = Number(limit ?? list.length)
    if (![start, size].every((v) => Number.isSafeInteger(v) && v >= 0))
      throw Error('分页参数应为非负整数')
    const rows = list.filter((row) => Object.entries(where).every(([k, v]) => row[k] === v))
    return output({
      ok: true,
      revision: state.revision,
      simulation: true,
      total: rows.length,
      data: rows.slice(start, start + size),
    })
  }
  if (filter || port || (stdin && json !== undefined)) throw Error('参数冲突')
  const data = parse(stdin ? fs.readFileSync(0, 'utf8') : (json ?? '{}'))
  const requests = key === 'batch' ? data : [{ resource: key, action, id, data }]
  if (!Array.isArray(requests)) throw Error('batch 需要 JSON 数组')
  if (!dry && !yes && requests.some((r) => r.action === 'delete')) throw Error('删除需要 --yes')
  const { results, revision: next } = store.write(requests, revision, dry)
  output({
    ok: true,
    simulation: true,
    dryRun: !!dry,
    revision: next,
    data: key === 'batch' ? results : results[0],
  })
}
function fail(e) {
  console.error(JSON.stringify({ ok: false, error: e.message }))
  process.exitCode = 1
}
main().catch(fail)
