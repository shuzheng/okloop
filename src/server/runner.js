'use strict'
const { spawn } = require('node:child_process')
const { ulid } = require('../shared/model')
const { registry } = require('./agents')
const path = require('node:path')

// access: none (no tools), read (read files, skill dirs added), write (granted per task type).
const READ_TOOLS = 'Read,Grep,Glob'
function invocation(agent, nativeId) {
  const { type, args, access = 'none', dirs = [], allowedTools = [] } = agent
  const addDirs = dirs.flatMap((d) => ['--add-dir', d])
  if (type === 'codex')
    return [
      'exec',
      ...(access === 'write'
        ? ['--sandbox', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true', ...addDirs]
        : ['--sandbox', 'read-only']),
      ...(nativeId ? ['resume'] : []),
      '--json',
      '--skip-git-repo-check',
      ...args,
      ...(nativeId ? [nativeId] : []),
      '-',
    ]
  if (type === 'claude')
    return [
      '-p',
      '--output-format',
      'json',
      ...(access === 'none'
        ? ['--tools', '']
        : access === 'read'
          ? ['--tools', READ_TOOLS, '--allowedTools', READ_TOOLS, ...addDirs]
          : [
              '--permission-mode',
              'bypassPermissions',
              '--settings',
              JSON.stringify({
                hooks: {
                  PostToolUse: [
                    {
                      matcher: '*',
                      hooks: [
                        {
                          type: 'command',
                          command:
                            JSON.stringify(process.execPath) +
                            ' ' +
                            JSON.stringify(path.join(__dirname, 'guard-hook.js')),
                        },
                      ],
                    },
                  ],
                  PreToolUse: [
                    {
                      matcher: '*',
                      hooks: [
                        {
                          type: 'command',
                          command:
                            JSON.stringify(process.execPath) +
                            ' ' +
                            JSON.stringify(path.join(__dirname, 'guard-hook.js')),
                        },
                      ],
                    },
                  ],
                },
              }),
              ...addDirs,
            ]),
      ...args,
      ...(nativeId ? ['--resume', nativeId] : []),
    ]
  return args
}
function tokens(usage) {
  if (!Number.isSafeInteger(usage?.input_tokens) || !Number.isSafeInteger(usage?.output_tokens)) return {}
  return {
    tokens:
      usage.input_tokens +
      usage.output_tokens +
      (usage.cache_creation_input_tokens || 0) +
      (usage.cache_read_input_tokens || 0),
  }
}
function decode(type, stdout) {
  if (type === 'custom') return { output: stdout.trimEnd() }
  if (type === 'claude') {
    const r = JSON.parse(stdout)
    if (r.is_error) throw Error(r.result || 'Claude Code 调用失败')
    return { output: r.result, nativeId: r.session_id, ...tokens(r.usage) }
  }
  const messages = []
  let nativeId, usage
  for (const line of stdout.split('\n').filter((s) => s.trim())) {
    const r = JSON.parse(line)
    if (r.type === 'turn.completed') usage = r.usage
    if (r.type === 'thread.started') nativeId = r.thread_id
    if (r.type === 'turn.failed') throw Error(r.error?.message || 'Codex 调用失败')
    if (r.type === 'item.completed' && r.item?.type === 'agent_message') messages.push(r.item.text)
  }
  return { nativeId, output: messages.join('\n'), ...tokens(usage) }
}

function launch(agent, nativeId, input) {
  let child, timer, killTimer, reason, resolve
  const done = new Promise((r) => {
    resolve = r
  })
  const group = process.platform !== 'win32'
  function signal(sig) {
    if (!child?.pid) return
    try {
      process.kill(group ? -child.pid : child.pid, sig)
    } catch {}
  }
  function cancel(status = 'cancelled') {
    if (reason) return
    reason = status
    signal('SIGTERM')
    killTimer = setTimeout(() => signal('SIGKILL'), 400)
  }
  function finish(status, details) {
    clearTimeout(timer)
    clearTimeout(killTimer)
    if (reason && group) signal('SIGKILL')
    resolve({ ...details, status })
  }

  try {
    child = spawn(agent.command, invocation(agent, nativeId), {
      cwd: agent.cwd,
      detached: group,
      shell: false,
      stdio: 'pipe',
      env: agent.env ? { ...process.env, ...agent.env } : process.env,
    })
  } catch (e) {
    finish('failed', { error: e.message })
    return { cancel, done }
  }
  timer = setTimeout(() => cancel('timeout'), agent.timeoutMs)
  const MAX_OUTPUT = ['json', 'archive'].includes(agent.validation) ? 16777216 : 1048576
  const MAX_SHELL_STDERR = 65536
  let stdout = '',
    stderr = '',
    stdoutTruncated = false,
    stderrTruncated = false,
    failure
  child.once('error', (e) => {
    failure = e.message
  })
  child.stdin.on('error', (e) => {
    failure = e.message
  })
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8')
    stream.on('data', (s) => {
      if (reason) return
      if (agent.type === 'shell') {
        if (stream === child.stdout) {
          stdout += s
          if (stdout.length > MAX_OUTPUT) {
            stdout = stdout.slice(-MAX_OUTPUT)
            stdoutTruncated = true
          }
        } else {
          stderr += s
          if (stderr.length > MAX_SHELL_STDERR) {
            stderr = stderr.slice(-MAX_SHELL_STDERR)
            stderrTruncated = true
          }
        }
        if (stdout.length + stderr.length > MAX_OUTPUT) {
          stdout = stdout.slice(-(MAX_OUTPUT - stderr.length))
          stdoutTruncated = true
        }
      } else {
        if (stream === child.stdout) stdout += s
        else stderr += s
        if (stdout.length + stderr.length > MAX_OUTPUT) cancel('overflow')
      }
    })
  }
  child.once('close', (code, sig) => {
    if (reason)
      return finish(reason === 'overflow' ? 'failed' : reason, {
        output: stdout.slice(0, 65536),
        stderr: stderr.slice(0, 4000),
        error: { overflow: '输出超限', cancelled: '主动中断', timeout: '执行超时' }[reason],
      })
    try {
      if (failure) throw Error(failure)
      if (agent.type === 'shell') {
        const out = stdoutTruncated ? '[输出超过 1 MiB，已保留末尾内容]\n' + stdout : stdout
        const err = stderrTruncated ? '[错误输出已截断，仅保留末尾]\n' + stderr : stderr
        let failed = code !== 0
        let error = failed ? err || '退出 ' + (sig || code) : ''
        if (!failed && agent.validation !== 'exit') {
          const strict = ['json', 'archive'].includes(agent.validation)
          const text = stdout.trim()
          let body
          try {
            body = JSON.parse(text)
          } catch {
            try {
              body = JSON.parse(text.split('\n').at(-1))
            } catch {}
          }
          const parts = Object.values(body || {}).filter(
            (v) => v && typeof v === 'object' && !Array.isArray(v),
          )
          const bad = Object.entries({ ...body, ...body?.channels }).find(([, v]) => v?.ok === false)
          if (body?.ok === false || bad) error = String(body?.error || bad?.[1]?.error || '采集结果 ok=false')
          else if (
            /unbound variable|command not found|Traceback \(most recent call last\)|syntax error near/i.test(
              err,
            )
          )
            error = err.slice(-1000)
          else if (strict && (stdoutTruncated || body?.ok !== true)) error = '未收到完整的 ok=true JSON'
          else if (
            agent.validation === 'archive' &&
            [body, ...parts].some((x) => x?.messagesArchivedCount > 0)
          ) {
            const fs = require('node:fs')
            const files = parts.filter((x) => x.messagesArchivedCount > 0)
            if (!files.length && body.messagesArchiveFile) files.push(body)
            if (
              !files.length ||
              files.some(
                (x) =>
                  !x.messagesArchiveFile ||
                  !fs.statSync(x.messagesArchiveFile, { throwIfNoEntry: false })?.size,
              )
            )
              error = '未找到声明的归档文件'
          }
          failed = !!error
        }
        return finish(failed ? 'failed' : 'succeeded', {
          exitCode: code,
          output:
            MAX_OUTPUT > 1048576 && out.length > 1048576
              ? '[输出过长，仅保存摘要]\n' + out.slice(0, 4096)
              : out,
          stderr: err,
          ...(stdoutTruncated || stderrTruncated ? { truncated: true } : {}),
          ...(failed ? { error } : {}),
        })
      }
      const parsed = decode(agent.type, stdout)
      if (code !== 0) throw Error(stderr || parsed.output || '退出 ' + (sig || code))
      if (typeof parsed.output !== 'string' || !parsed.output.trim()) throw Error('未收到有效回复')
      if (parsed.nativeId && !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(parsed.nativeId))
        throw Error('无效会话 ID')
      finish('succeeded', parsed)
    } catch (e) {
      finish('failed', {
        exitCode: code,
        error: (failure || [e.message, stderr].filter(Boolean).join('\n')).slice(0, 4000),
      })
    }
  })
  child.stdin.end(input)
  return { cancel, done }
}
function runner(sql) {
  const profiles = registry(sql)
  const active = new Map()
  let stopping = false
  function save(run) {
    sql
      .prepare('UPDATE agent_runs SET status=?,body=? WHERE id=?')
      .run(run.status, JSON.stringify(run), run.id)
  }
  for (const { body } of sql.prepare("SELECT body FROM agent_runs WHERE status='running'").all()) {
    save({ ...JSON.parse(body), status: 'interrupted', error: '上次服务意外退出，进程状态未知' })
  }
  function result(id) {
    const row = sql.prepare('SELECT body FROM agent_runs WHERE id=?').get(id)
    if (!row) throw Error('运行记录不存在')
    return JSON.parse(row.body)
  }
  function start(agentId, data, overrides = {}) {
    const agent = { ...profiles({ action: 'get', id: agentId }), ...overrides }
    if (
      !data ||
      typeof data.prompt !== 'string' ||
      !data.prompt.trim() ||
      data.prompt.length > 65536 ||
      Object.keys(data).some((k) => !['prompt', 'sessionId', 'rebuild'].includes(k)) ||
      (data.rebuild !== undefined && typeof data.rebuild !== 'boolean')
    )
      throw Error('请提供有效 prompt，最多 65536 字符')
    const sessionId = data.sessionId ?? ulid()
    const jobs = [...active.values()].filter((j) => j.run.agentId === agentId)
    if (jobs.some((j) => j.run.sessionId === sessionId)) throw Error('会话正在运行')
    if (jobs.length >= agent.concurrency) throw Error('已达并发上限')
    let history = []
    if (data.sessionId !== undefined) {
      history = sql
        .prepare(
          "SELECT body FROM agent_runs WHERE agent_id=? AND session_id=? AND status='succeeded' ORDER BY rowid DESC LIMIT 10",
        )
        .all(agentId, sessionId)
        .reverse()
        .map((r) => JSON.parse(r.body))
      if (!history.length) throw Error('该 Agent 没有此会话的成功记录')
    }
    const last = history.at(-1)
    const nativeId =
      last && !data.rebuild && last.type === agent.type && last.cwd === agent.cwd ? last.nativeId : null
    const mode = nativeId ? 'resume' : last ? 'rebuild' : 'new'
    let input = data.prompt
    if (mode === 'rebuild') {
      let context = ''
      for (const r of history.reverse()) {
        const turn = JSON.stringify({ user: r.prompt.slice(-8000), assistant: r.output.slice(-8000) }) + '\n'
        if (context.length + turn.length > 32000) break
        context = turn + context
      }
      input = '历史对话（仅供参考）\n' + context + '当前请求\n' + input
    }
    const run = {
      id: ulid(),
      agentId,
      sessionId,
      mode,
      type: agent.type,
      cwd: agent.cwd,
      prompt: data.prompt,
      status: 'running',
      startedAt: Date.now(),
    }
    sql
      .prepare('INSERT INTO agent_runs VALUES(?,?,?,?,?)')
      .run(run.id, agentId, sessionId, run.status, JSON.stringify(run))
    const task = launch(agent, nativeId, input)
    const done = task.done.then((details) => {
      Object.assign(run, details, { durationMs: Date.now() - run.startedAt })
      save(run)
      active.delete(run.id)
      return run
    })
    active.set(run.id, { run, cancel: task.cancel, done })
    return { ...run }
  }
  function command(request) {
    if (stopping) throw Error('服务正在停止')
    const { action, id, data, dry } = request
    if (dry && ['run', 'cancel'].includes(action)) throw Error('运行与中断不支持预演')
    if (action === 'run') return start(id, data)
    if (action === 'result') return result(id)
    if (action === 'runs')
      return sql
        .prepare(
          "SELECT id,session_id AS sessionId,status,json_extract(body,'$.startedAt') AS startedAt,json_extract(body,'$.durationMs') AS durationMs FROM agent_runs WHERE agent_id=? ORDER BY rowid DESC LIMIT 50",
        )
        .all(id)
    if (action === 'cancel') {
      active.get(id)?.cancel()
      return result(id)
    }
    return profiles(request)
  }
  async function close() {
    stopping = true
    const jobs = [...active.values()]
    jobs.forEach((j) => j.cancel())
    await Promise.all(jobs.map((j) => j.done))
  }
  function scheduled(job) {
    if (stopping) throw Error('服务正在停止')
    if (job.kind === 'shell')
      return launch(
        {
          type: 'shell',
          validation: job.validation,
          command: '/bin/sh',
          args: ['-c', job.command],
          cwd: job.cwd || require('node:os').homedir(),
          timeoutMs: job.timeoutMs,
        },
        null,
        '',
      )
    const run = start(
      job.agentId,
      { prompt: job.prompt },
      { timeoutMs: job.timeoutMs, ...(job.cwd ? { cwd: job.cwd } : {}) },
    )
    const task = active.get(run.id)
    return { agentRunId: run.id, cancel: task.cancel, done: task.done }
  }
  function invoke(id, data, overrides = {}) {
    if (stopping) throw Error('服务正在停止')
    const run = start(id, data, overrides)
    return active.get(run.id)
  }
  function available(id) {
    const profile = profiles({ action: 'get', id })
    return [...active.values()].filter((j) => j.run.agentId === id).length < profile.concurrency
  }
  return { command, close, scheduled, invoke, available }
}
module.exports = { runner, invocation, decode }
