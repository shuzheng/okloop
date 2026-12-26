'use strict'
const { setImmediate: yieldToIO } = require('node:timers/promises')
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto')
const hash = (x) => crypto.createHash('sha256').update(x).digest('hex')
function expand(value, format) {
  if (format !== 'otlp') return Array.isArray(value) ? value : [value]
  const logs = value.resourceLogs?.flatMap((r) =>
    r.scopeLogs.flatMap((s) => s.logRecords.map((l) => ({ ...l, resource: r.resource, scope: s.scope }))),
  )
  if (!logs?.length) throw Error('需要 OTLP JSON resourceLogs')
  return logs
}
const pick = (...values) => values.find((v) => (typeof v === 'string' && v.trim()) || typeof v === 'number')
const TIME_KEYS = [
  'occurredAt',
  'ts',
  'timestamp',
  'messageTime',
  'messageTimeReadable',
  'committed_date',
  'created_at',
  'createdAt',
  'time',
  'date',
]
function eventTime(e) {
  if (e.timeUnixNano) return Number(e.timeUnixNano) / 1e6
  for (const key of [...TIME_KEYS, 'queriedAt']) {
    const value = e[key]
    if (value === undefined || value === null || value === '') continue
    let ms = Number(value)
    if (!Number.isFinite(ms)) ms = Date.parse(value)
    if (!Number.isFinite(ms)) throw Error('事件时间无效 ' + key)
    return ms < 1e11 ? ms * 1000 : ms
  }
  return Date.now()
}
function normalize(e) {
  if (!e || typeof e !== 'object' || Array.isArray(e) || !Object.keys(e).length)
    throw Error('事件须为非空对象')
  const raw = JSON.stringify(e)
  const content = e.text ?? e.content ?? e.message ?? e.body?.stringValue ?? e.url ?? raw
  const body = typeof content === 'string' ? content : JSON.stringify(content)
  const firstLine = body.split('\n').find((s) => s.trim())?.trim().slice(0, 60)
  return [
    String(pick(e.source, e.product) ?? 'local'),
    String(pick(e.kind, e.type, e.event_type) ?? (e.messageId != null ? 'message' : 'event')),
    String(e.source_event_id ?? e.eventId ?? e.messageId ?? e.id ?? hash(raw)),
    String(pick(e.title, e.subject, e.sessionName, e.app, e.kind, firstLine) ?? '事件'),
    body,
    String(e.url || ''),
    Math.trunc(eventTime(e)),
    raw,
  ]
}
module.exports = function (ctx) {
  const { sql, exec, one, query, atomic, register, every, ulid, audit } = ctx
  const insert = sql.prepare(
    'INSERT INTO events(rowid,id,datasource_id,source,event_type,source_event_id,title,content,url,occurred_at,raw_json,ingested_at,batch_id) VALUES((SELECT n+1 FROM event_watermark),?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(datasource_id,source_event_id) DO NOTHING',
  )
  // A batch is one pull or one push request. Analysis only sees finished batches.
  exec('UPDATE event_batches SET finished_at=started_at WHERE finished_at IS NULL')
  function openBatch(id) {
    const batch = ulid()
    exec('INSERT INTO event_batches(id,datasource_id,started_at) VALUES(?,?,?)', batch, id, Date.now())
    return batch
  }
  function closeBatch(batch, added) {
    if (added) exec('UPDATE event_batches SET finished_at=?,added=? WHERE id=?', Date.now(), added, batch)
    else exec('DELETE FROM event_batches WHERE id=?', batch)
  }
  const due = new Map()
  const pulls = new Map()
  function invalidate(id) {
    due.delete(id)
    pulls.delete(id)
  }
  function source(id) {
    const row = one('SELECT config_json FROM datasources WHERE id=?', id)
    if (!row) throw Error('数据源不存在')
    return JSON.parse(row.config_json)
  }
  const visible = ({ digest, ...s }) => s
  function save(id, data, rotate = false) {
    const old = id
      ? source(id)
      : {
          id: ulid(),
          name: '',
          mode: 'pull',
          format: 'jsonl',
          root: '',
          pattern: '*.jsonl',
          match: 'glob',
          intervalMs: 60000,
          enabled: false,
          icon: 'db',
          order: 0,
        }
    old.ownerId ??= ''
    old.personalActivity ??= false
    old.recordOnly ??= false
    old.role ??= old.recordOnly ? 'record' : 'active'
    const c = { ...old }
    for (const [k, v] of Object.entries(data)) {
      if (!Object.hasOwn(old, k) || ['id', 'digest'].includes(k) || typeof v !== typeof old[k])
        throw Error('数据源字段无效 ' + k)
      c[k] = v
    }
    if (!Object.hasOwn(data,'role') && Object.hasOwn(data,'recordOnly')) c.role = data.recordOnly ? 'record' : 'active'
    c.recordOnly = c.role !== 'active'
    if (
      !['active','record','context'].includes(c.role) ||
      c.ownerId !== c.ownerId.trim() || c.ownerId.length > 128 ||
      !c.name.trim() ||
      !['push', 'pull'].includes(c.mode) ||
      !['json', 'jsonl', 'otlp'].includes(c.format) ||
      !['glob', 'regex'].includes(c.match) ||
      !Number.isSafeInteger(c.intervalMs) ||
      c.intervalMs < 1000 ||
      !Number.isInteger(c.order)
    )
      throw Error('数据源配置无效')
    if (c.mode === 'pull') {
      if (
        !path.isAbsolute(c.root) ||
        !fs.statSync(c.root).isDirectory() ||
        !c.pattern ||
        path.isAbsolute(c.pattern) ||
        c.pattern.split('/').includes('..')
      )
        throw Error('请填写绝对目录和相对匹配规则')
      if (c.match === 'regex') new RegExp(c.pattern)
    }
    const token =
      c.mode === 'push' && (!old.digest || rotate) ? crypto.randomBytes(32).toString('hex') : null
    if (token) c.digest = hash(token)
    if (c.mode === 'pull') delete c.digest
    const now = Date.now()
    atomic(() => {
      exec(
        'INSERT INTO datasources VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,mode=excluded.mode,pull_path=excluded.pull_path,pull_interval_ms=excluded.pull_interval_ms,config_json=excluded.config_json,updated_at=excluded.updated_at',
        c.id,
        c.name,
        c.mode,
        c.root,
        c.intervalMs,
        JSON.stringify(c),
        now,
        now,
      )
      if (old.format !== c.format) exec('DELETE FROM loop_datasource_cursors WHERE datasource_id=?', c.id)
      audit(id ? 'update' : 'create', 'source', c.id)
    })
    invalidate(c.id)
    return { ...visible(c), ...(token ? { token } : {}) }
  }
  function problem(id, file, e) {
    exec(
      'INSERT INTO intake_errors VALUES(?,?,?,?,?)',
      ulid(),
      id,
      file,
      e.message.slice(0, 500),
      Date.now(),
    )
  }
  function ingest(c, text, file, batch) {
    let added = 0,
      duplicates = 0,
      invalid = 0
    const bad = (e) => {
      if (!file) throw e
      invalid++
      problem(c.id, file, e)
    }
    const lines = c.format === 'jsonl' ? text.split('\n') : [text]
    for (const [index, line] of lines.entries()) {
      if (!line.trim()) continue
      let rows
      try {
        rows = expand(JSON.parse(line), c.format)
      } catch (e) {
        if (c.format !== 'jsonl') throw e
        bad(e)
        return { added, duplicates, invalid, retryLine: index }
      }
      for (const value of rows) {
        let fields
        try {
          fields = normalize(value)
        } catch (e) {
          bad(e)
          if (c.format === 'jsonl') return { added, duplicates, invalid, retryLine: index }
          continue
        }
        if (insert.run(ulid(), c.id, ...fields, Date.now(), batch).changes) added++
        else duplicates++
      }
    }
    return { added, duplicates, invalid }
  }
  async function fileBatch(c, file, total, cancelled, batch) {
    const fd = fs.openSync(file, 'r')
    try {
      const stat = fs.fstatSync(fd)
      if (!stat.isFile()) return
      const read = (start, size) => {
        const b = Buffer.alloc(size)
        return b.subarray(0, fs.readSync(fd, b, 0, size, start))
      }
      const signature = (n) =>
        stat.dev + ':' + stat.ino + ':' + hash(read(Math.max(0, n - 256), Math.min(n, 256)))
      const prev = one(
        'SELECT * FROM loop_datasource_cursors WHERE datasource_id=? AND file_path=?',
        c.id,
        file,
      )
      let offset = prev?.byte_offset || 0
      if (offset > stat.size || signature(offset) !== prev?.signature) offset = 0
      if (offset === stat.size) return
      if (c.format !== 'jsonl') offset = 0
      const bytes = read(offset, Math.min(16 * 1024 * 1024, stat.size - offset))
      const length = c.format === 'jsonl' ? bytes.lastIndexOf(10) + 1 : bytes.length
      if (!length) {
        if (bytes.length >= 16 * 1024 * 1024) throw Error('单条记录超过 16 MiB')
        return
      }
      // Bound synchronous SQLite work. Yield only after committing events and their byte cursor.
      let start = 0
      while (start < length) {
        let end = length
        if (c.format === 'jsonl') {
          end = start
          for (let n = 0; n < 400 && end < length && end - start < 256 * 1024; n++)
            end = bytes.indexOf(10, end) + 1
        }
        const result = atomic(() => {
          const { retryLine, ...counts } = ingest(c, bytes.toString('utf8', start, end), file, batch)
          let consumed = end
          if (retryLine !== undefined) {
            consumed = start
            for (let i = 0; i < retryLine; i++) consumed = bytes.indexOf(10, consumed) + 1
          }
          const cursor = offset + consumed
          exec(
            'INSERT INTO loop_datasource_cursors VALUES(?,?,?,?,?,?) ON CONFLICT(datasource_id,file_path) DO UPDATE SET byte_offset=excluded.byte_offset,updated_at=excluded.updated_at,signature=excluded.signature',
            ulid(),
            c.id,
            file,
            cursor,
            Date.now(),
            signature(cursor),
          )
          return counts
        })
        for (const k of Object.keys(result)) total[k] += result[k]
        if (result.invalid || end === length) break
        start = end
        await yieldToIO()
        if (cancelled()) break
      }
    } finally {
      fs.closeSync(fd)
    }
  }
  function pull(id) {
    if (pulls.has(id)) return pulls.get(id)
    const c = source(id)
    if (c.mode !== 'pull') throw Error('仅支持 Pull')
    due.set(id, Date.now() + c.intervalMs)
    const cancelled = () => ctx.stopping() || pulls.get(id) !== pending
    const pending = Promise.resolve()
      .then(() => collect(c, cancelled))
      .finally(() => {
        if (pulls.get(id) === pending) pulls.delete(id)
      })
    pulls.set(id, pending)
    return pending
  }
  async function collect(c, cancelled) {
    const { id } = c
    const total = { added: 0, duplicates: 0, invalid: 0, errors: 0 }
    const batch = openBatch(id)
    try {
      const re = c.match === 'regex' ? new RegExp(c.pattern) : null
      const files = re
        ? fs.readdirSync(c.root, { recursive: true }).filter((f) => re.test(f))
        : fs.globSync(c.pattern, { cwd: c.root })
      for (const f of files) {
        if (cancelled()) break
        const file = path.resolve(c.root, f)
        try {
          if (
            !fs.lstatSync(file).isFile() ||
            path.relative(fs.realpathSync(c.root), fs.realpathSync(file)).startsWith('..')
          )
            continue
          await fileBatch(c, file, total, cancelled, batch)
          await yieldToIO()
        } catch (e) {
          problem(id, file, e)
          total.errors++
        }
      }
    } catch (e) {
      problem(id, c.root, e)
      total.errors++
    } finally {
      closeBatch(batch, total.added)
    }
    if (total.added) ctx.flow.sourceAdded(id)
    return total
  }
  ctx.authorize = (id, auth) => {
    const row = one("SELECT config_json FROM datasources WHERE id=? AND mode='push'", id)
    if (!row || !auth?.startsWith('Bearer ')) return false
    const c = JSON.parse(row.config_json)
    return c.enabled && crypto.timingSafeEqual(Buffer.from(c.digest), Buffer.from(hash(auth.slice(7))))
  }
  ctx.push = (id, text, auth) => {
    if (!ctx.authorize(id, auth)) throw Error('认证失效')
    try {
      const result = atomic(() => {
        const batch = openBatch(id)
        const r = ingest(source(id), text, null, batch)
        closeBatch(batch, r.added)
        return r
      })
      if (result.added) ctx.flow.sourceAdded(id)
      return result
    } catch (e) {
      problem(id, 'push', e)
      throw e
    }
  }
  const list = () =>
    query('SELECT config_json FROM datasources')
      .map((r) => visible(JSON.parse(r.config_json)))
      .sort((a, b) => a.order - b.order)
  every(() => {
    for (const c of list())
      if (c.enabled && c.mode === 'pull' && !ctx.collectRoundOpen?.([c.id]) && !pulls.has(c.id) && !(due.get(c.id) > Date.now()))
        ctx.track(() => pull(c.id)).catch((error) => problem(c.id, c.root, error))
  })
  register('receiver.list', list)
  register('receiver.create', (_, data) => save(null, data))
  register('receiver.update', save)
  register('receiver.rotate', (id) => save(id, {}, true))
  register('receiver.delete', (id) => {
    source(id)
    if (one('SELECT 1 FROM loop_datasources WHERE datasource_id=?', id)) throw Error('请先解除 Loop 关联')
    exec('DELETE FROM datasources WHERE id=?', id)
    invalidate(id)
    return { id }
  })
  register('receiver.pull', pull)
  register('receiver.cursors', (id) =>
    query('SELECT * FROM loop_datasource_cursors WHERE datasource_id=?', id),
  )
  register('receiver.errors', (id) =>
    query(
      'SELECT * FROM intake_errors WHERE (? IS NULL OR source_id=?) ORDER BY rowid DESC LIMIT 100',
      id || null,
      id || null,
    ),
  )
  register('receiver.event', (id) => one('SELECT * FROM events WHERE id=?', id))
  register('receiver.eventDelete', (id) => {
    if (!id) throw Error('请指定事件 ID')
    return atomic(() => {
      const event = one('SELECT id,title,source,datasource_id,source_event_id FROM events WHERE id=?', id)
      if (!event) throw Error('事件不存在')
      exec('DELETE FROM task_events WHERE event_id=?', id)
      exec('UPDATE tasks SET event_id=NULL WHERE event_id=?', id)
      exec('DELETE FROM events WHERE id=?', id)
      audit('delete', 'event', id, {
        title: event.title,
        source: event.source,
        datasourceId: event.datasource_id,
        sourceEventId: event.source_event_id,
      })
      return { id }
    })
  })
  register('receiver.eventTypes', (id, d) => {
    const sourceIds = Array.isArray(d?.sourceIds)
      ? [...new Set(d.sourceIds.filter((s) => typeof s === 'string' && s.trim()))]
      : []
    const sourceId = id || d?.sourceId || null
    if (sourceIds.length) {
      return query(
        'SELECT event_type AS type,count(*) AS count FROM events WHERE datasource_id IN (' +
          sourceIds.map(() => '?').join(',') +
          ') GROUP BY event_type ORDER BY count DESC,event_type ASC',
        ...sourceIds,
      )
    }
    return query(
      'SELECT event_type AS type,count(*) AS count FROM events WHERE (? IS NULL OR datasource_id=?) GROUP BY event_type ORDER BY count DESC,event_type ASC',
      sourceId,
      sourceId,
    )
  })
  register('receiver.events', (_, d) => {
    const clauses = ['1'],
      args = []
    for (const [k, col, op] of [
      ['sourceId', 'datasource_id', '='],
      ['type', 'event_type', '='],
      ['since', 'occurred_at', '>='],
      ['until', 'occurred_at', '<='],
      ['before', 'rowid', '<'],
    ]) {
      if (d[k]) {
        clauses.push(col + op + '?')
        args.push(d[k])
      }
    }
    if (Array.isArray(d.sourceIds)) {
      const sourceIds = [...new Set(d.sourceIds.filter((s) => typeof s === 'string' && s.trim()))]
      if (sourceIds.length) {
        clauses.push('datasource_id IN (' + sourceIds.map(() => '?').join(',') + ')')
        args.push(...sourceIds)
      }
    }
    if (Array.isArray(d.types)) {
      const types = [...new Set(d.types.filter((t) => typeof t === 'string' && t.trim()))]
      if (types.length) {
        clauses.push('event_type IN (' + types.map(() => '?').join(',') + ')')
        args.push(...types)
      }
    }
    if (d.q) {
      clauses.push(
        '(rowid IN (SELECT rowid FROM event_search WHERE event_search MATCH ?) OR instr(title,?) OR instr(content,?))',
      )
      args.push('"' + d.q.replaceAll('"', '""') + '"', d.q, d.q)
    }
    return query(
      'SELECT rowid AS seq,id,datasource_id,event_type,title,substr(content,1,300) AS content,occurred_at FROM events WHERE ' +
        clauses.join(' AND ') +
        ' ORDER BY rowid DESC LIMIT 100',
      ...args,
    )
  })
}
module.exports.normalize = normalize
