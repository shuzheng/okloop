'use strict'
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const parse = JSON.parse
function serve(store, { agents, core, jobs, logs, token, sign, shutdown }) {
  let latest = null
  // Explicit public paths keep server code and local state out of the web root.
  const assets = new Map([
    ['/', 'web/login.html'],
    ['/workbench', 'web/workbench.html'],
    ['/shared/model.js', 'shared/model.js'],
    ...['workbench.css', 'workbench.js', 'effects.js', 'management.js', 'agents.js', 'jobs.js', 'console.js', 'buttonfx.js', 'inbox.js'].map(
      (name) => ['/' + name, 'web/' + name],
    ),
  ])
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' }
  const server = http.createServer(async (req, res) => {
    const send = (code, data) => {
      res.writeHead(code, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(data))
    }
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    if (req.headers.host !== '127.0.0.1:' + server.address().port)
      return send(403, { error: 'invalid host' })
    try {
      if (/^\/health\/[0-9a-f]{64}$/.test(req.url)) return res.end(sign(req.url.slice(8)))
      if (req.url === '/api/stop' && req.method === 'POST') {
        if (req.headers.authorization !== 'Bearer ' + token) return send(401, { error: '未授权' })
        res.once('finish', shutdown)
        return send(200, { ok: true })
      }
      const auth = req.headers.authorization
      const push = /^\/api\/datasource\/otel\/([0-9A-Z]{26})$/.exec(req.url)
      if (push && req.method === 'POST') {
        if (!core.authorize(push[1], auth)) return send(401, { error: '数据源认证失败' })
        let text = ''
        req.setEncoding('utf8')
        for await (const chunk of req) {
          text += chunk
          if (text.length > 16000000) throw Error('请求过大')
        }
        return send(200, core.push(push[1], text, auth))
      }
      const asset = assets.get(req.url)
      if (
        (!asset || req.url === '/workbench') &&
        auth !== 'Bearer ' + sign('browser') &&
        auth !== 'Bearer ' + token
      )
        return send(401, { error: '请使用 okloop start 返回的 loginUrl 登录' })
      if (req.method === 'GET' && asset) {
        res.setHeader('Content-Type', types[path.extname(asset)] + '; charset=utf-8')
        return res.end(fs.readFileSync(path.join(__dirname, '..', asset)))
      }
      if (req.method === 'GET' && req.url === '/api/revision')
        return send(200, { revision: store.state().revision })
      if (req.url === '/api/live' && req.method === 'GET') {
        if (!latest || latest.revision !== store.state().revision)
          return send(404, { error: '暂无预览快照，使用 snapshot 读取持久化数据' })
        return send(200, latest)
      }
      if (req.method === 'GET' && req.url === '/api/daemon-logs') return send(200, logs())
      if (req.method === 'GET' && req.url === '/api/settings') return send(200, store.settings())
      if (
        !(['/api/core', '/api/agents', '/api/jobs'].includes(req.url) && req.method === 'POST') &&
        !['/api/state', '/api/live', '/api/settings'].includes(req.url)
      )
        return send(404, { error: 'not found' })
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
      if (req.url === '/api/core') return send(200, await core.command(parse(raw)))
      if (req.url === '/api/jobs') return send(200, jobs.command(parse(raw)))
      if (req.url === '/api/agents') return send(200, agents.command(parse(raw)))
      if (req.url === '/api/settings') return send(200, store.configure(parse(raw)))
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
  return server
}
module.exports = { serve }
