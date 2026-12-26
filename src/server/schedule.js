'use strict'
const fs = require('node:fs')
const path = require('node:path')

function field(text, min, max) {
  const values = new Set()
  for (const part of text.split(',')) {
    const match = /^(\*|\d{1,2})(?:-(\d{1,2}))?(?:\/(\d{1,2}))?$/.exec(part)
    if (!match) throw Error('Cron 字段无效')
    const [, from, to, step] = match
    const start = from === '*' ? min : Number(from)
    const end = to ? Number(to) : from === '*' || step ? max : start
    if (
      (to && from === '*') ||
      start < min ||
      end > max ||
      end < start ||
      step === '0' ||
      Number(step) === 0
    )
      throw Error('Cron 范围或步长无效')
    for (let n = start; n <= end; n += Number(step || 1)) values.add(n)
  }
  return values
}
function nextCron(expr, after) {
  const fields = expr.trim().split(/\s+/)
  if (fields.length !== 5) throw Error('Cron 需要分、时、日、月、周五个字段')
  const [minutes, hours, days, months, week] = [
    [0, 59],
    [0, 23],
    [1, 31],
    [1, 12],
    [0, 7],
  ].map(([min, max], i) => field(fields[i], min, max))
  if (week.has(7)) week.add(0)
  const either = ![fields[2], fields[4]].some((f) => f.startsWith('*'))
  const date = new Date(Math.floor(after / 60000) * 60000 + 60000)
  // Eight years covers the leap-year gap across a non-leap century.
  const limit = after + 366 * 8 * 86400000
  while (date.getTime() <= limit) {
    const day = days.has(date.getDate()),
      weekday = week.has(date.getDay())
    if (!months.has(date.getMonth() + 1) || !(either ? day || weekday : day && weekday)) {
      date.setHours(24, 0, 0, 0)
      continue
    }
    if (hours.has(date.getHours()) && minutes.has(date.getMinutes())) return date.getTime()
    date.setTime(date.getTime() + 60000)
  }
  throw Error('Cron 没有可执行的日期')
}
function nextAt(job, now, anchor = now) {
  if (job.cron) return nextCron(job.cron, now)
  return anchor + (Math.floor((now - anchor) / job.intervalMs) + 1) * job.intervalMs
}
function validate(data, old, profiles) {
  const defaults = {
    name: '',
    kind: 'shell',
    command: '',
    agentId: '',
    prompt: '',
    cwd: '',
    timeoutMs: 120000,
    retries: 0,
    retryDelayMs: 5000,
    overlap: 'skip',
    intervalMs: 60000,
    cron: '',
    enabled: false,
    collectRound: false,
    sourceId: '',
    validation: 'auto',
  }
  if (
    !data ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    Object.keys(data).some((k) => !Object.hasOwn(defaults, k))
  )
    throw Error('定时任务字段无效')
  const c = { ...defaults, ...old, ...data }
  for (const key of ['name', 'command', 'prompt', 'agentId', 'cwd', 'cron']) {
    if (typeof c[key] !== 'string' || c[key].includes('\0') || c[key].length > 65536)
      throw Error('无效字段 ' + key)
  }
  if (!c.name.trim() || typeof c.enabled !== 'boolean' || !['skip', 'parallel'].includes(c.overlap))
    throw Error('请检查名称、启用状态和重叠策略')
  if (typeof c.sourceId!=='string'||!['auto','json','archive','exit'].includes(c.validation)) throw Error('无效的采集配置')
  if (c.validation==='archive' && (!c.sourceId || !c.collectRound)) throw Error('归档校验需要绑定采集轮次和数据源')
  if (typeof c.collectRound !== 'boolean') throw Error('采集轮次只能是开或关')
  for (const [key, min, max] of [
    ['intervalMs', 1000, 31536000000],
    ['timeoutMs', 1, 3600000],
    ['retries', 0, 10],
    ['retryDelayMs', 1000, 86400000],
  ]) {
    if (!Number.isSafeInteger(c[key]) || c[key] < min || c[key] > max)
      throw Error(key + ' 范围 ' + min + '–' + max)
  }
  if (c.cron.length > 256) throw Error('Cron 过长')
  if (c.cron) nextCron(c.cron, Date.now())
  if (c.cwd && (!path.isAbsolute(c.cwd) || !fs.statSync(c.cwd, { throwIfNoEntry: false })?.isDirectory()))
    throw Error('请填写有效的绝对工作目录')
  if (c.kind === 'agent') {
    if (!c.prompt.trim() || !c.agentId) throw Error('请选择 Agent 并填写提示词')
    profiles({ action: 'get', id: c.agentId })
    c.command = ''
  } else if (c.kind === 'shell' && c.command.trim()) {
    c.agentId = c.prompt = ''
  } else throw Error('请检查任务类型和命令')
  return c
}
module.exports = { nextAt, validate }
