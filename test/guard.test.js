const test = require('node:test')
const assert = require('node:assert/strict')
const { inspect } = require('../src/server/guard')

test('guard allows ordinary commands and blocks destructive ones', () => {
  assert.equal(inspect('Bash', { command: 'git status' }, '/tmp'), null)
  assert.equal(inspect('Bash', { command: 'rm -rf ./tmp-build' }, '/tmp/work'), null)
  assert.match(inspect('Bash', { command: 'rm -rf /Users/zhangshuzheng' }, '/tmp'), /递归删除/)
  assert.match(inspect('Bash', { command: 'git reset --hard HEAD' }, '/tmp'), /Git/)
  assert.match(inspect('Write', { file_path: '/etc/hosts' }, '/tmp'), /系统或凭据/)
})

test('a grant binds one exact call, cannot be replayed or reused for different input', (t) => {
  const fs = require('node:fs')
  const dir = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'okgrant-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const file = dir + '/denied'
  const operation = { tool: 'Write', input: { file_path: '/etc/hosts' }, cwd: dir }
  const invoke = (input, until = Date.now() + 10000) =>
    JSON.parse(
      require('node:child_process').execFileSync(
        process.execPath,
        [require.resolve('../src/server/guard-hook')],
        {
          input: JSON.stringify({ tool_name: operation.tool, tool_input: input, cwd: dir }),
          env: {
            ...process.env,
            OKLOOP_GUARD_FILE: file,
            OKLOOP_GRANT: JSON.stringify({ operation: JSON.stringify(operation), until }),
          },
        },
      ),
    )
  assert.equal(invoke({ file_path: '/etc/other' }).hookSpecificOutput.permissionDecision, 'deny')
  assert.equal(invoke(operation.input, 1).hookSpecificOutput.permissionDecision, 'deny')
  assert.deepEqual(invoke(operation.input), {})
  assert.equal(invoke(operation.input).hookSpecificOutput.permissionDecision, 'deny')
})
