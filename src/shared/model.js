'use strict'
// Shared by the standalone demo, the loopback server and the CLI.
const OkModel = (() => {
  const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
  function ulid() {
    let now = Date.now(),
      id = ''
    for (let i = 0; i < 10; i++) {
      id = alphabet[now % 32] + id
      now = Math.floor(now / 32)
    }
    for (const b of crypto.getRandomValues(new Uint8Array(16))) id += alphabet[b % 32]
    return id
  }
  const fields = {
    sources: {
      name: '名称',
      icon: [
        'file',
        'chat',
        'monitor',
        'globe',
        'git',
        'terminal',
        'activity',
        'checkBox',
        'error',
        'mail',
        'send',
        'book',
        'branch',
        'split',
      ],
      mode: ['pull', 'push'],
      path: '文件路径或匹配规则',
      format: ['jsonl', 'json', 'otlp'],
      minutes: 5,
      enabled: true,
    },
    schedules: {
      name: '名称',
      sourceId: 'sources',
      kind: ['shell', 'agent'],
      agent: ['codex', 'claude', 'hermes'],
      command: '命令或提示词',
      minutes: 5,
      enabled: true,
    },
    skills: { name: '名称', path: '个人 Skill 目录', approval: true, protectedFiles: '只读文件' },
    loops: {
      name: '名称',
      sourceIds: 'sources[]',
      pins: 'sources[]',
      skillId: 'skills',
      agent: ['codex', 'claude', 'hermes'],
      prompt: '分析与人工确认规则',
      limit: 12,
      analyzeMinutes: 5,
      executeMinutes: 1,
      evolveMinutes: 30,
      enabled: true,
    },
    tasks: { name: '任务标题', loopId: 'loops', note: '任务说明', status: ['pending', 'waiting_hitl'] },
    events: { name: '事件内容', sourceId: 'sources' },
  }
  const required = {
    sources: ['name'],
    schedules: ['name', 'command'],
    skills: ['name', 'path'],
    loops: ['name', 'skillId', 'sourceIds'],
    tasks: ['name', 'loopId'],
    events: ['name', 'sourceId'],
  }
  const actions = {
    sources: ['enable', 'disable'],
    schedules: ['enable', 'disable', 'run'],
    skills: [],
    loops: ['enable', 'disable', 'run'],
    tasks: ['approve', 'reject', 'retry', 'run'],
    events: [],
    logs: [],
    metrics: [],
  }
  const schema = {
    fields,
    required,
    actions,
    fieldGuide: {
      string: 'text label or reference to named resource',
      number: 'positive integer with default',
      boolean: 'default value',
      array: 'enum, first is default',
      'sources[]': 'ordered source IDs',
    },
    batchExample: [
      { resource: 'sources', action: 'create', data: { name: 'Inbox', mode: 'push' }, attach: [] },
    ],
    readOnly: ['metrics', 'logs'],
    appendOnly: ['events'],
    simulation: true,
  }
  function check(ok, message) {
    if (!ok) throw Error(message)
  }
  function get(db, key, id) {
    const item = db[key].find((x) => x.id === id)
    check(item, key + ' 记录不存在 ' + id)
    return item
  }
  function metrics(db) {
    return db.loops.map((l) => {
      const sources = l.sourceIds.map((id) => get(db, 'sources', id))
      const tasks = db.tasks.filter((t) => t.loopId === l.id)
      const collected = sources.reduce((a, s) => a + s.count, 0)
      const analyzed = sources.reduce((a, s) => a + (l.cursors[s.id] || 0), 0)
      return {
        id: l.id,
        name: l.name,
        collected,
        analyzed,
        backlog: collected - analyzed,
        completed: tasks.filter((t) => t.status === 'succeeded').length,
        waiting: tasks.filter((t) => t.status === 'waiting_hitl').length,
        learned: l.learned,
      }
    })
  }
  function record(db, resource, action, item) {
    const log = {
      id: ulid(),
      time: new Date().toISOString(),
      resource,
      action,
      targetId: item.id,
      name: item.name,
      loopId: item.loopId || (resource === 'loops' ? item.id : undefined),
    }
    db.logs.unshift(log)
    return log
  }
  function validate(db, key, item) {
    for (const field of required[key]) check(item[field]?.length, '缺少必填字段 ' + field)
    if (item.name)
      check(
        !db[key].some((x) => x.id !== item.id && x.name === item.name) ||
          ['events', 'tasks'].includes(key),
        '名称重复',
      )
    if (key === 'sources' && item.mode === 'pull') check(item.path, 'Pull 数据源需要路径')
    if (key === 'loops') {
      get(db, 'skills', item.skillId)
      for (const id of item.sourceIds) get(db, 'sources', id)
      check(
        item.pins.length <= 3 && item.pins.every((id) => item.sourceIds.includes(id)),
        '置顶项必须属于当前 Loop，最多 3 个',
      )
    }
    if (item.sourceId) get(db, 'sources', item.sourceId)
    if (item.loopId) get(db, 'loops', item.loopId)
  }
  function change(db, { resource: key, action, id, data = {}, attach }) {
    check(Object.hasOwn(fields, key), '未知资源')
    check(data && typeof data === 'object' && !Array.isArray(data), '需要 JSON 对象')
    check(typeof action === 'string', '操作必须是字符串')
    const create = action === 'create'
    check(!create || !id, '新建不能指定 ID')
    check(create || action === 'update' || Object.keys(data).length === 0, '该操作不接受 data')
    check(
      attach === undefined || (key === 'sources' && (create || action === 'update')),
      'attach 只用于新增或编辑数据源',
    )
    const item = create ? { id: ulid(), created: new Date().toISOString() } : get(db, key, id)
    if (!create) check(key !== 'events', '历史事件仅允许追加')
    if (create || action === 'update') {
      if (create) {
        if (key === 'sources') item.count = 0
        if (key === 'loops') Object.assign(item, { cursors: {}, learned: 0 })
      }
      for (const k of Object.keys(data)) check(Object.hasOwn(fields[key], k), '未知字段 ' + k)
      for (const [k, type] of Object.entries(fields[key])) {
        if (!create && !Object.hasOwn(data, k)) continue
        let v = Object.hasOwn(data, k)
          ? data[k]
          : Array.isArray(type)
            ? type[0]
            : type === 'sources[]'
              ? []
              : typeof type === 'string'
                ? ''
                : type
        if (typeof type === 'number')
          check(Number.isSafeInteger(v) && v > 0 && v <= 1000000, k + ' 需要正整数')
        else if (typeof type === 'boolean') check(typeof v === 'boolean', k + ' 需要布尔值')
        else if (type === 'sources[]')
          check(
            Array.isArray(v) && new Set(v).size === v.length && v.every((x) => typeof x === 'string'),
            k + ' 需要不重复的 ID 数组',
          )
        else {
          check(typeof v === 'string' && v.length <= (k === 'name' ? 100 : 8192), '文本无效 ' + k)
          v = v.trim()
          if (Array.isArray(type)) check(type.includes(v), '无效选项 ' + k)
        }
        if (!create && key === 'tasks')
          check(
            !['status', 'loopId'].includes(k) && ['pending', 'waiting_hitl'].includes(item.status),
            '任务状态只能通过审批或执行操作改变',
          )
        item[k] = v
      }
      validate(db, key, item)
      if (create) db[key].unshift(item)
      if (attach !== undefined) {
        check(key === 'sources' && Array.isArray(attach), 'attach 需要 Loop ID 数组')
        for (const lid of attach) get(db, 'loops', lid)
        for (const l of db.loops) {
          if (attach.includes(l.id)) {
            if (!l.sourceIds.includes(item.id)) l.sourceIds.push(item.id)
          } else {
            l.sourceIds = l.sourceIds.filter((x) => x !== item.id)
            l.pins = l.pins.filter((x) => x !== item.id)
          }
          validate(db, 'loops', l)
        }
      }
      if (key === 'events') {
        const src = get(db, 'sources', item.sourceId)
        check(src.enabled, '数据源已停用')
        src.count++
      }
    } else if (action === 'delete') {
      check(
        key !== 'sources' || !db.loops.some((l) => l.sourceIds.length === 1 && l.sourceIds.includes(id)),
        '请先为关联 Loop 选择其他数据源',
      )
      if (key === 'sources') {
        for (const l of db.loops) {
          l.sourceIds = l.sourceIds.filter((x) => x !== id)
          l.pins = l.pins.filter((x) => x !== id)
          delete l.cursors[id]
        }
        for (const j of db.schedules)
          if (j.sourceId === id) {
            j.sourceId = ''
            j.enabled = false
          }
      }
      if (key === 'skills') check(!db.loops.some((l) => l.skillId === id), '请先更换关联 Loop 的 Skill')
      if (key === 'loops') check(!db.tasks.some((t) => t.loopId === id), '请先处理并移除关联任务')
      db[key].splice(db[key].indexOf(item), 1)
    } else {
      check(actions[key].includes(action), '不支持该操作')
      if (action === 'enable' || action === 'disable') item.enabled = action === 'enable'
      else if (key === 'tasks') {
        const next = {
          approve: ['waiting_hitl', 'approved'],
          reject: ['waiting_hitl', 'rejected'],
          retry: ['failed', 'pending'],
          run: ['pending approved', 'succeeded'],
        }[action]
        check(next[0].split(' ').includes(item.status), '不允许从 ' + item.status + ' 执行 ' + action)
        item.status = next[1]
      } else if (action === 'run') {
        check(item.enabled, '请先启用')
        if (key === 'loops') {
          for (const sid of item.sourceIds) {
            const source = get(db, 'sources', sid)
            if (source.enabled)
              item.cursors[sid] = Math.min(source.count, (item.cursors[sid] || 0) + item.limit)
          }
          const next = db.tasks.findLast(
            (t) => t.loopId === id && ['pending', 'approved'].includes(t.status),
          )
          if (next) change(db, { resource: 'tasks', action: 'run', id: next.id })
        }
        item.lastRun = new Date().toISOString()
      }
    }
    record(db, key, action, item)
    return item
  }
  function apply(state, requests) {
    check(
      Array.isArray(requests) && requests.length > 0 && requests.length <= 200,
      '需要 1 至 200 条操作',
    )
    const db = structuredClone(state)
    const results = requests.map((r) => change(db, r))
    db.revision++
    return { db, results }
  }
  function seed() {
    const db = {
      revision: 1,
      sources: [],
      schedules: [],
      skills: [],
      loops: [],
      tasks: [],
      events: [],
      logs: [],
    }
    const hot = '#ff976e',
      iris = '#b499ff',
      mint = '#59dfbd',
      blue = '#79baff',
      amber = '#ffc273',
      red = '#ff8084'
    const catalog = [
      ['企信消息', 'chat', blue, 1248, 5, 'qixin', '消息归档'],
      ['电脑事件', 'monitor', mint, 865, 10, 'computer', '应用与终端记录'],
      ['浏览器事件', 'globe', '#88a2ff', 642, 10, 'browser', '浏览器活动'],
      ['GitLab 动态', 'git', hot, 186, 15, 'gitlab', '提交与合并请求'],
      ['Agent会话', 'terminal', '#c69afa', 324, 5, 'agent', '本机会话记录'],
      ['流水线', 'activity', mint, 510, 5, 'pipeline', '构建与测试结果'],
      ['缺陷工单', 'checkBox', amber, 285, 10, 'tickets', '缺陷与处理进展'],
      ['服务告警', 'error', red, 112, 5, 'alerts', '服务运行告警'],
      ['代码评审', 'branch', iris, 842, 10, 'reviews', '评审意见'],
      ['工作邮件', 'mail', blue, 571, 15, 'mail', '项目邮件'],
      ['发布记录', 'send', mint, 64, 30, 'release', '版本与发布动态'],
      ['技术文档', 'book', hot, 342, 30, 'notes', '技术文档更新'],
      ['测试报告', 'file', blue, 425, 15, 'tests', '用例与报告'],
      ['需求变更', 'split', amber, 137, 15, 'changes', '需求变更记录'],
    ]
    const configs = [
      {
        name: '工作分身',
        skill: 'shuzheng',
        ids: [0, 1, 2, 3, 4],
        limit: 12,
        offset: 0.1,
        done: 86,
        waiting: 8,
      },
      {
        name: '研发助手',
        skill: 'dev-notes',
        ids: [3, 5, 6, 0, 4, 8, 7, 9, 10, 11, 12, 13],
        limit: 7,
        offset: 1.7,
        done: 41,
        waiting: 5,
      },
    ]
    const src = catalog.map(([name, icon, color, count, minutes, slug]) => {
      const path = '~/.fs-message-collector-' + slug + '/*.jsonl'
      const row = change(db, {
        resource: 'sources',
        action: 'create',
        data: { name, icon, path, minutes },
      })
      Object.assign(row, { count, slug, color })
      change(db, {
        resource: 'schedules',
        action: 'create',
        data: { name: name + '采集', sourceId: row.id, command: 'fs-message-collector-' + slug, minutes },
      })
      return row
    })
    configs.forEach((c, index) => {
      const skill = change(db, {
        resource: 'skills',
        action: 'create',
        data: {
          name: c.skill,
          path: index ? '~/.okloop/skills/dev-notes' : '~/git/gitlab/shuzheng-skill',
          protectedFiles: 'references/work-content.md',
        },
      })
      const loop = change(db, {
        resource: 'loops',
        action: 'create',
        data: { name: c.name, sourceIds: c.ids.map((i) => src[i].id), skillId: skill.id, limit: c.limit },
      })
      const lag = index ? [31, 7, 18, 42, 0, 21, 6, 0, 8, 11, 35, 2] : [12, 6, 0, 3, 5]
      c.ids.forEach((i, j) => (loop.cursors[src[i].id] = src[i].count - lag[j]))
      loop.learned = index ? 13 : 24
      const titles = index
        ? [
            '复核接口测试报告',
            '整理构建失败原因',
            '生成版本变更摘要',
            '汇总合并请求',
            '检查发布清单',
            '整理待修复缺陷',
            '归档回归测试结果',
            '提取代码评审意见',
            '整理技术文档',
            '生成迭代周报',
          ]
        : [
            '整理接口联调记录',
            '汇总本周提交记录',
            '生成工作日报草稿',
            '归纳浏览器调研资料',
            '提取会议行动项',
            '整理回归测试清单',
            '汇总项目讨论进展',
            '归档代码审查结论',
            '提炼常用命令',
            '更新今日工作时间线',
          ]
      const examples = index
        ? [
            ['确认合并请求评审意见', '需要确认对外回复内容', 'branch', '拟回复评审意见并附上测试结果。'],
            ['更新测试排查手册', '复核一条排查经验', 'book', '重试前先检查构建缓存和依赖版本。'],
          ]
        : [
            [
              '发送项目进度给研发群',
              '需确认发送范围和摘要内容',
              'send',
              '已整理本轮项目进展，拟发送到研发群。请确认收件范围和摘要措辞。',
            ],
            [
              '更新个人 Skill 的回复习惯',
              '新增 1 条偏好，等待审阅',
              'book',
              '在技术讨论中，先给出处理结论，再列出验证依据。已在两次独立对话中观察到该习惯。',
            ],
            [
              '同步会议行动项到团队日程',
              '涉及外部日历写入',
              'clock',
              '拟添加两项会议跟进提醒，执行前需要确认。',
            ],
          ]
      function task(name, status, i, note = '') {
        const t = change(db, {
          resource: 'tasks',
          action: 'create',
          data: { name, note, loopId: loop.id },
        })
        Object.assign(t, { status, sourceId: loop.sourceIds[i % loop.sourceIds.length] })
        return t
      }
      examples.forEach(([name, reason, ic, note], i) =>
        Object.assign(task(name, 'waiting_hitl', i, note), { reason, ic }),
      )
      task(index ? '归档流水线报告' : '导出历史周报', 'failed', 1, '导出目录不可用')
      for (let i = 0; i < c.done; i++) task(titles[i % 10], 'succeeded', i)
      for (let i = 0; i < c.waiting; i++) task(titles[9 - i], 'pending', i + 2)
    })
    db.loops.reverse()
    db.sources.reverse()
    db.schedules.reverse()
    db.logs = []
    return db
  }
  return { ulid, schema, apply, seed, metrics }
})()
if (typeof module !== 'undefined') module.exports = OkModel
