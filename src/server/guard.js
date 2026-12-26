'use strict'
// Judge a tool call by effect. Ordinary work is allowed. Destructive system actions need a person.
const path = require('node:path')

const PROTECTED = [
  /^\/$/,
  /^\/System(\/|$)/,
  /^\/Library(\/|$)/,
  /^\/etc(\/|$)/,
  /^\/var(\/|$)/,
  /^\/usr(\/|$)/,
  /^\/bin(\/|$)/,
  /^\/sbin(\/|$)/,
  /^\/private\/etc(\/|$)/,
  /^\/dev(\/|$)/,
]

function textOf(input) {
  if (!input || typeof input !== 'object') return ''
  return [input.command, input.file_path, input.path, input.notebook_path]
    .filter((v) => typeof v === 'string')
    .join('\n')
}

function dangerousPath(file, cwd) {
  if (!file) return false
  const resolved = path.resolve(cwd || '/', file)
  if (PROTECTED.some((re) => re.test(resolved))) return true
  const home = process.env.HOME || ''
  return ['.ssh', '.gnupg', 'Library/LaunchAgents', 'Library/LaunchDaemons'].some(
    (name) => resolved === path.join(home, name) || resolved.startsWith(path.join(home, name) + path.sep),
  )
}

function inspect(tool, input, cwd) {
  const command = typeof input?.command === 'string' ? input.command : ''
  const reasons = []
  if (/(delete|destroy|purge|terminate|revoke|format_disk|drop_table)/i.test(tool))
    reasons.push('工具涉及删除或不可逆更改')
  if (
    /\b(rm|rmdir)\b.*(?:--recursive|-[a-z]*r[a-z]*)\b/i.test(command) &&
    !/^rm -rf \.\/[a-z0-9_-]+$/i.test(command.trim())
  )
    reasons.push('递归删除')
  if (
    /\b(sudo|shutdown|reboot|mkfs|diskutil|chmod|chown)\b|\bdelete\s+from\b|\b(reset --hard|push -f)\b|(?:>|\btee\s).*?(?:\/etc\/|\.ssh\/|\/System\/)/i.test(
      command,
    )
  )
    reasons.push('高风险系统或数据操作')
  if (tool === 'Write' || tool === 'Edit' || tool === 'NotebookEdit') {
    const file = input?.file_path || input?.path || input?.notebook_path
    if (dangerousPath(file, cwd)) reasons.push('改写系统或凭据路径')
  }
  if (tool === 'Bash' || command) {
    const c = command.replace(/\s+/g, ' ')
    if (
      /\brm\b[^\n]*\s(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\b/.test(c) &&
      /(\s\/|\s~|\s\$HOME|\s\/Users\b|\s\/System\b|\s\/Library\b|\s\/etc\b)/.test(c)
    )
      reasons.push('递归删除系统或用户目录')
    if (/\b(mkfs|diskutil\s+erase)\b/.test(c) || /\bdd\b[^\n]*\bof=\/dev\//.test(c)) reasons.push('擦除磁盘')
    if (/\b(shutdown|reboot|halt)\b/.test(c)) reasons.push('关机或重启')
    if (/\bgit\s+push\b[^\n]*--force|\bgit\s+reset\s+--hard\b|\bgit\s+clean\s+-[a-zA-Z]*f/.test(c))
      reasons.push('强制改写 Git 历史或工作区')
    if (/\b(DROP\s+(TABLE|DATABASE)|TRUNCATE\s+TABLE)\b/i.test(c)) reasons.push('删除数据库对象')
    if (/\b(kubectl\s+delete|helm\s+uninstall)\b/.test(c)) reasons.push('删除集群资源')
    if (/\b(curl|wget)\b[^\n]*\|\s*(sudo\s+)?(ba)?sh\b/.test(c)) reasons.push('下载后直接执行脚本')
    if (/\b(launchctl\s+(bootout|unload)|crontab\s+-r)\b/.test(c)) reasons.push('卸载系统服务或清空定时任务')
    if (/\bsudo\b/.test(c) && /\b(rm|dd|mkfs|shutdown|reboot)\b/.test(c))
      reasons.push('以管理员身份执行破坏性命令')
  }
  if (!reasons.length) return null
  const text = textOf(input)
  return reasons.join('；') + (text ? '：' + text.slice(0, 180) : '')
}

module.exports = { inspect }
