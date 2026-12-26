#!/usr/bin/env node
'use strict'
const fs = require('node:fs')
const { inspect } = require('./guard')

let raw = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (chunk) => {
  raw += chunk
})
process.stdin.on('end', () => {
  let event = {}
  try {
    event = JSON.parse(raw || '{}')
  } catch {
    process.stderr.write('无法核对操作')
    process.exitCode = 2
    return
  }
  if (event.hook_event_name === 'PostToolUse') {
    const file = process.env.OKLOOP_GUARD_FILE
    if (file && !['Read', 'Glob', 'Grep'].includes(event.tool_name)) {
      const log = file + '.receipts'
      if ((fs.statSync(log, { throwIfNoEntry: false })?.size || 0) < 2097152)
        fs.appendFileSync(log, JSON.stringify(event.tool_response ?? '').slice(0, 65536) + '\n', {
          mode: 0o600,
        })
    }
    process.stdout.write('{}')
    return
  }
  const reason = inspect(event.tool_name, event.tool_input || {}, event.cwd)
  if (!reason) {
    process.stdout.write('{}')
    return
  }
  const file = process.env.OKLOOP_GUARD_FILE
  const operation = JSON.stringify({ tool: event.tool_name, input: event.tool_input, cwd: event.cwd })
  if (!file) {
    process.exitCode = 2
    return
  }
  const grant = process.env.OKLOOP_GRANT
  if (grant) {
    const permission = JSON.parse(grant)
    if (permission.operation === operation && permission.until > Date.now()) {
      try {
        fs.writeFileSync(file + '.used', '1', { flag: 'wx' })
        process.stdout.write('{}')
        return
      } catch {}
    }
  }
  fs.appendFileSync(file, JSON.stringify({ reason, operation }) + '\n')
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: '危险操作已拦截，需要本人确认：' + reason,
      },
    }),
  )
})
