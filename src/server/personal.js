'use strict'
const fs = require('node:fs'),
  path = require('node:path')
const { execFileSync } = require('node:child_process')
function git(root, ...args) {
  return execFileSync('git', ['--no-optional-locks', '-C', root, ...args], {
    encoding: 'utf8',
    timeout: 20000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trimEnd()
}
function safe(root, file) {
  const target = path.resolve(root, file)
  const rel = path.relative(root, target)
  if (
    !rel ||
    rel.startsWith('..') ||
    path.isAbsolute(rel) ||
    rel.split(path.sep).some((k) => k.startsWith('.')) ||
    fs.realpathSync(root) !== root
  )
    throw Error('路径不允许')
  let current = root
  for (const part of rel.split(path.sep)) {
    current = path.join(current, part)
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('不允许符号链接')
  }
  return target
}
function read(root, file) {
  const target = safe(root, file)
  const stat = fs.statSync(target)
  if (!stat.isFile() || stat.size > 512 * 1024 || !/[.](md|txt|json|jsonc|mmd)$/i.test(file))
    throw Error('仅支持 512 KiB 内的文本文件')
  return fs.readFileSync(target, 'utf8')
}
module.exports = function (ctx) {
  const { register, one, query, exec, ulid, audit, agents } = ctx
  function get(id) {
    const row = one('SELECT config FROM personal_skills WHERE id=?', id)
    if (!row) throw Error('个人 Skill 不存在')
    return JSON.parse(row.config)
  }
  function save(id, d) {
    const c = id
      ? get(id)
      : {
          id: ulid(),
          name: '',
          root: '',
          readonly: ['SKILL.md'],
          approval: true,
          commit: false,
          push: false,
        }
    for (const [k, v] of Object.entries(d)) {
      if (k === 'init' && !id) continue
      if (!Object.hasOwn(c, k) || k === 'id' || typeof v !== typeof c[k]) throw Error('配置无效 ' + k)
      c[k] = v
    }
    if (
      !c.name.trim() ||
      !path.isAbsolute(c.root) ||
      !Array.isArray(c.readonly) ||
      !c.readonly.every((s) => typeof s === 'string' && s.trim()) ||
      (c.push && !c.commit)
    )
      throw Error('请检查名称、绝对路径、只读列表和 Git 设置')
    if (!id && d.init === true) {
      fs.mkdirSync(c.root, { recursive: true })
      if (fs.readdirSync(c.root).length) throw Error('新建需要空目录，已有目录请导入')
      fs.mkdirSync(path.join(c.root, 'references'))
      fs.writeFileSync(path.join(c.root, 'SKILL.md'), '# ' + c.name + '\n', { flag: 'wx' })
    }
    c.root = fs.realpathSync(c.root)
    read(c.root, 'SKILL.md')
    exec(
      'INSERT INTO personal_skills VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET root=excluded.root,config=excluded.config',
      c.id,
      c.root,
      JSON.stringify(c),
    )
    audit(id ? 'update' : 'create', 'personal', c.id)
    return c
  }
  function listFiles(root) {
    const files = []
    function walk(dir) {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (ent.name.startsWith('.') || ent.isSymbolicLink()) continue
        const f = path.join(dir, ent.name)
        if (ent.isDirectory()) walk(f)
        else if (ent.isFile() && /[.](md|txt|json|jsonc|mmd)$/i.test(f))
          files.push(path.relative(root, f))
      }
    }
    if (fs.realpathSync(root) !== root) throw Error('目录已改变')
    walk(root)
    return files
  }
  function info(id) {
    const { root } = get(id),
      files = listFiles(root)
    let status = null,
      history = ''
    try {
      status = git(root, 'status', '--porcelain', '--', '.')
      history = git(root, 'log', '-15', '--oneline', '--', '.')
    } catch {}
    return { root, files, status, history }
  }
  function optional(root, file) {
    return fs.existsSync(safe(root, file)) ? read(root, file) : ''
  }
  function context(id, evolve = false) {
    const { root } = get(id)
    const index = optional(root, 'references/INDEX.md')
      .split('\n').filter(line => !line.includes('schedules/')).join('\n').slice(0, 12000)
    const references = index ? [] : listFiles(root)
      .filter(f => f.startsWith('references/') || /^skills\/[^/]+\/SKILL.md$/.test(f))
      .slice(0, 200).map(path => ({ path }))
    return {
      root,
      instructions: read(root, 'SKILL.md').slice(0, 18000),
      index,
      references,
      ...(evolve && {
        evolution: ['rules', 'quality', 'maintenance'].map(name =>
          optional(root, 'references/evolution/' + name + '.md').slice(0, 3500)),
      }),
    }
  }
  // Resolve canonical paths only. Generated indexes, raw material and owner-managed
  // documents cannot be selected by model output, including on case-insensitive disks.
  function target(skill, file, create = false) {
    if (typeof file !== 'string' || !file.startsWith('references/') ||
        path.normalize(file) !== file || !file.endsWith('.md') ||
        /[\\\x00-\x1f:*?\[\]]|(?:^|\/)(?:index|skill|work-content|okloop)\.md$|\/(?:originals|evolution|schedules)\//i.test(file))
      throw Error('经验目标路径不允许')
    const dest = safe(skill.root, file)
    if (fs.existsSync(dest)) {
      if (!listFiles(skill.root).includes(file)) throw Error('请使用原始文件路径')
    } else if (!create || fs.existsSync(safe(skill.root, 'references/INDEX.md'))) {
      throw Error('经验目标文件不存在')
    }
    return file
  }
  register('personal.create', (_, d) => save(null, d))
  register('personal.update', save)
  register('personal.list', () =>
    query('SELECT config FROM personal_skills').map((r) => JSON.parse(r.config)),
  )
  register('personal.delete', (id) => {
    get(id)
    exec('DELETE FROM personal_skills WHERE id=?', id)
    audit('delete', 'personal', id)
    return { id }
  })
  register('personal.info', info)
  register('personal.preview', (id, d) => read(get(id).root, d.file))
  register('personal.test', async (id, d) => {
    const content = read(get(id).root, d.file || 'SKILL.md')
    const result = await agents.invoke(d.agentId, {
      prompt: content + '\n' + (d.prompt || '请按上面的测试规则回复，不调用工具。'),
    }).done
    return result
  })
  ctx.personal = { get, context, target, safe, read, git }
}
