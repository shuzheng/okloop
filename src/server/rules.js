'use strict'
// 任务规则用 Markdown 表格书写，保存时解析成结构化规则，确认和权限由服务端强制执行。
// 表格外的文字作为补充说明原样交给分析和执行。
const crypto = require('node:crypto')

const COLUMNS = {
  name: ['规则', '名称', '任务类型', 'name'],
  description: ['什么时候用', '适用场景', '场景', 'description', 'when'],
  confirm: ['人工确认', '确认', 'confirm'],
  access: ['权限', 'access'],
  allowedTools: ['允许工具', '工具', 'allowedTools', 'tools'],
  agent: ['执行 Agent', '执行Agent', 'Agent', 'agent'],
  prompt: ['执行说明', '执行规则', '说明', 'prompt'],
}
const CONFIRM = { 始终确认: 'always', 需要确认: 'always', always: 'always', 由分析判断: 'agent', 分析判断: 'agent', agent: 'agent', 无需确认: 'never', 自动执行: 'never', never: 'never' }
const ACCESS = { 无: 'none', 无工具: 'none', none: 'none', 只读: 'read', read: 'read', 可写: 'write', write: 'write' }
const CONFIRM_TEXT = { always: '始终确认', agent: '由分析判断', never: '无需确认' }
const ACCESS_TEXT = { none: '无', read: '只读', write: '可写' }

const clean = (s) => s.trim().replace(/^`+|`+$/g, '').replace(/<br\s*\/?>/gi, '\n').trim()
const cells = (line) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((c) => c.replace(/\\\|/g, '|'))
const keyOf = (name) => 'rule_' + crypto.createHash('sha1').update(name).digest('hex').slice(0, 10)

// agents: [{ id, name }]。返回 { types, notes }，格式错误时抛出带行号的中文错误。
function parse(text, agents = []) {
  const lines = String(text || '').split('\n')
  const types = [],
    notes = [],
    names = new Set()
  let head = null
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const at = '第 ' + (i + 1) + ' 行'
    if (!/^\s*\|/.test(line)) {
      head = null
      notes.push(line)
      continue
    }
    const row = cells(line)
    if (!head) {
      head = row.map((h) => {
        const t = clean(h)
        const field = Object.keys(COLUMNS).find((k) => COLUMNS[k].some((x) => x.toLowerCase() === t.toLowerCase()))
        if (!field) throw Error(at + '：不认识的列「' + t + '」')
        return field
      })
      if (!head.includes('name')) throw Error(at + '：表格需要「规则」列')
      if (!/^\s*\|?\s*:?-{3,}/.test(lines[i + 1] || '')) throw Error(at + '：表头下一行应为 |---|---| 分隔行')
      i++
      continue
    }
    const v = {}
    head.forEach((field, j) => (v[field] = clean(row[j] || '')))
    if (!v.name && !Object.values(v).some(Boolean)) continue
    if (!v.name) throw Error(at + '：规则名称不能为空')
    if (/[:：]/.test(v.name) || v.name.length > 40) throw Error(at + '：规则名称不超过 40 字，且不含冒号')
    if (names.has(v.name)) throw Error(at + '：规则「' + v.name + '」重复')
    names.add(v.name)
    const confirm = v.confirm ? CONFIRM[v.confirm] : 'always'
    if (!confirm) throw Error(at + '：人工确认只能填 始终确认 / 由分析判断 / 无需确认')
    const access = v.access ? ACCESS[v.access] : 'none'
    if (!access) throw Error(at + '：权限只能填 无 / 只读 / 可写')
    const allowedTools = (v.allowedTools || '')
      .split(/[,，;；\n]/)
      .map(clean)
      .filter((s) => s && !/^(无|不限|-)$/.test(s))
    if (allowedTools.length && access !== 'write') throw Error(at + '：只有「可写」规则才能限定允许工具')
    let agentId = ''
    if (v.agent && !/^(默认|-)$/.test(v.agent)) {
      const a = agents.find((x) => x.id === v.agent || x.name === v.agent)
      if (!a) throw Error(at + '：找不到执行 Agent「' + v.agent + '」')
      agentId = a.id
    }
    types.push({
      key: keyOf(v.name),
      name: v.name,
      description: v.description || '',
      prompt: v.prompt || '',
      agentId,
      confirm,
      access,
      allowedTools,
    })
  }
  if (types.length > 30) throw Error('任务规则最多 30 条')
  return { types, notes: notes.join('\n').trim() }
}

// 把旧的结构化规则转成表格，方便在界面上继续编辑
function render(types, agents = []) {
  if (!types.length) return ''
  const cell = (s) => String(s || '').replace(/\|/g, '\\|').replace(/\n/g, '<br>')
  const rows = types.map((t) =>
    [
      t.name,
      t.description,
      CONFIRM_TEXT[t.confirm || 'always'],
      ACCESS_TEXT[t.access || 'none'],
      (t.allowedTools || []).map((x) => '`' + x + '`').join(', '),
      agents.find((a) => a.id === t.agentId)?.name || t.agentId || '',
      t.prompt,
    ].map(cell),
  )
  return [
    '| 规则 | 什么时候用 | 人工确认 | 权限 | 允许工具 | 执行 Agent | 执行说明 |',
    '|---|---|---|---|---|---|---|',
    ...rows.map((r) => '| ' + r.join(' | ') + ' |'),
  ].join('\n')
}

module.exports = { parse, render, keyOf }
