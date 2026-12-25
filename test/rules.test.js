const { test } = require('node:test')
const assert = require('node:assert/strict')
const rules = require('../src/server/rules')

test('task rules parse from a markdown table and round-trip', () => {
  const text = [
    '| 规则 | 什么时候用 | 人工确认 | 权限 | 允许工具 | 执行 Agent |',
    '|---|---|---|---|---|---|',
    '| 资料整理 | 整理纪要 | 无需确认 | 无 | | |',
    '| 创建 issue | 有人报 bug | | 可写 | `Bash(multica *)`, Read | Codex |',
    '',
    '对外操作前先查重',
  ].join('\n')
  const { types, notes } = rules.parse(text, [{ id: 'A1', name: 'Codex' }])
  assert.equal(types.length, 2)
  assert.deepEqual(
    types.map((t) => [t.name, t.confirm, t.access, t.agentId]),
    [
      ['资料整理', 'never', 'none', ''],
      ['创建 issue', 'always', 'write', 'A1'],
    ],
  )
  assert.deepEqual(types[1].allowedTools, ['Bash(multica *)', 'Read'])
  assert.match(types[0].key, /^rule_[0-9a-f]{10}$/)
  assert.equal(notes, '对外操作前先查重')
  const again = rules.parse(rules.render(types, [{ id: 'A1', name: 'Codex' }]), [{ id: 'A1', name: 'Codex' }]).types
  assert.deepEqual(again, types)
})

test('task rules reject unclear values with a line number', () => {
  const head = '| 规则 | 人工确认 | 权限 | 允许工具 |\n|---|---|---|---|\n'
  assert.throws(() => rules.parse(head + '| a | 偶尔 | 无 | |'), /第 3 行.*人工确认/)
  assert.throws(() => rules.parse(head + '| a | 无需确认 | 只读 | Bash |'), /可写/)
  assert.throws(() => rules.parse(head + '| a | | | |\n| a | | | |'), /重复/)
  assert.throws(() => rules.parse('| 颜色 |\n|---|'), /不认识的列/)
})
