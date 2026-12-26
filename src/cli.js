'use strict'
const fs = require('node:fs')
const { control, recentLogs } = require('./server/runtime')
const model = require('./shared/model')
const args = process.argv.slice(2)
const output = (value) => console.log(JSON.stringify(value))
function option(key, flag = false) {
  const i = args.indexOf('--' + key)
  if (i < 0) return
  if (!flag && (!args[i + 1] || args[i + 1].startsWith('--'))) throw Error('缺少参数 --' + key)
  return flag ? !!args.splice(i, 1) : args.splice(i, 2)[1]
}
function parse(body) {
  try {
    return JSON.parse(body)
  } catch {
    throw Error('JSON 无效')
  }
}
const { open, resolveHome } = require('./server/store')
async function main() {
  const help = option('help', true),
    dry = option('dry-run', true),
    yes = option('yes', true),
    stdin = option('stdin', true)
  const json = option('json'),
    revision = option('if-revision'),
    port = option('port'),
    filter = option('where')
  const limit = option('limit'),
    offset = option('offset')
  const foreground = option('foreground', true)
  const home = resolveHome(option('home'))
  const asyncRun = option('async', true)
  const reportLoop=args[0]==='report'?option('loop'):undefined
  const [from,to]=args[0]==='report'?[option('from'),option('to')]:[]
  const [key, action, id, ...extra] = args
  if(key==='mcp')return require('./server/mcp')(home)
  if(key==='report'){
    const send=await require('./server/runtime').serviceCall(home,'core')
    const data=json?parse(json):stdin?parse(fs.readFileSync(0,'utf8')):{}
    if(from)data.from=Number(from)
    if(to)data.to=Number(to)
    if(['today','yesterday','weekly'].includes(action))data.period=action
    const name=['today','yesterday','weekly','timeline'].includes(action)?'summary':action
    return output({ok:true,data:await send({action:'report.'+name,id:reportLoop||id,data})})
  }
  if (help || !key || ['help', 'schema'].includes(key))
    return output({
      ok: true,
      commands: [
        'core RESOURCE.ACTION [ID] [--json JSON | --stdin] [--yes]',
        'report today|yesterday|weekly|timeline|summary|effects|review|ask|replay|rounds [LOOP_ID] [--json JSON]', 'mcp',
        'init',
        'start [--port 3210] [--foreground]',
        'stop',
        'restart',
        'status',
        'daemon-logs',
        'snapshot',
        'jobs list | get ID | create --json JSON | update ID --json JSON | delete ID --yes',
        'jobs enable ID | disable ID | run ID [--async] | runs ID | result RUN_ID | cancel RUN_ID',
        'agents detect | list | get ID | create --json JSON | update ID --json JSON | delete ID --yes',
        'agents run ID --json {"prompt":"...","sessionId":"optional","rebuild":false} [--async]',
        'agents runs ID | result RUN_ID | cancel RUN_ID',
        'settings get | settings update --json JSON',
        'live [--port 3210]',
        'schema',
        'RESOURCE list [--where JSON] [--limit N] [--offset N]',
        'RESOURCE get ID',
        'RESOURCE create --json JSON',
        'RESOURCE update ID --json JSON',
        'RESOURCE delete ID --yes',
        'RESOURCE ACTION ID',
        'batch --stdin',
      ],
      options: [
        '--home DIR',
        '--stdin instead of --json',
        '--dry-run',
        '--if-revision N',
        '--yes for delete',
      ],
      jobs: {
        simulation: false,
        kind: ['shell', 'agent'],
        fields: [
          'name',
          'command',
          'agentId',
          'prompt',
          'cwd',
          'cron',
          'intervalMs',
          'timeoutMs',
          'retries',
          'retryDelayMs',
          'collectRound','sourceId','validation',
          'overlap',
          'enabled',
        ],
        overlap: ['skip', 'parallel'],
        enabledByDefault: false,
      },
      core: require('./server/actions.json'),
      ...model.schema,
    })
  if (
    extra.length ||
    (['status', 'init', 'start', 'stop', 'restart', 'live', 'snapshot', 'batch'].includes(key) &&
      action) ||
    (['create', 'list'].includes(action) && id)
  )
    throw Error('多余参数')
  if (key === 'core') {
    if (
      !action ||
      dry ||
      filter ||
      port ||
      limit ||
      offset ||
      revision ||
      foreground ||
      asyncRun ||
      (stdin && json)
    )
      throw Error('使用 core RESOURCE.ACTION [ID] [--json JSON | --stdin]')
    if ((action.endsWith('.delete') || action.endsWith('.eventDelete')) && !yes) throw Error('删除需要 --yes')
    const send = await require('./server/runtime').serviceCall(home, 'core')
    const data = stdin || json ? parse(stdin ? fs.readFileSync(0, 'utf8') : json) : {}
    return output({ ok: true, data: await send({ action, id, data }) })
  }
  const managed = ['agents', 'jobs'].includes(key)
  if (asyncRun && !(managed && action === 'run')) throw Error('仅 agents run 和 jobs run 支持 --async')
  if (managed) {
    const write = ['create', 'update'].includes(action) || (key === 'agents' && action === 'run')
    if (
      ![
        'list',
        ...(key === 'agents' ? ['detect'] : ['enable', 'disable']),
        'get',
        'create',
        'update',
        'delete',
        'run',
        'runs',
        'result',
        'cancel',
      ].includes(action) ||
      Boolean(id) === ['list', 'detect', 'create'].includes(action) ||
      Boolean(json || stdin) !== write ||
      (json && stdin) ||
      port ||
      foreground ||
      revision ||
      limit ||
      offset ||
      filter ||
      (dry && !['create', 'update', 'delete'].includes(action))
    )
      throw Error(key + ' 参数错误，请查看 okloop schema')
    if (action === 'delete' && !yes && !dry) throw Error('删除需要 --yes')
    const data = write ? parse(stdin ? fs.readFileSync(0, 'utf8') : json) : undefined
    const send = await require('./server/runtime').serviceCall(home, key)
    let result = await send({ action, id, data, dry })
    if (action === 'run' && !asyncRun) {
      let cancel = false
      process.once('SIGINT', () => {
        cancel = true
      })
      while (result.status === 'running') {
        await require('node:timers/promises').setTimeout(300)
        result = await send({ action: cancel ? 'cancel' : 'result', id: result.id })
      }
      if (result.status !== 'succeeded') {
        process.exitCode = 1
        return console.error(JSON.stringify({ ok: false, error: result.error, data: result }))
      }
    }
    return output({ ok: true, dryRun: !!dry, data: result })
  }
  if (port !== undefined && (!/^\d+$/.test(port) || +port > 65535)) throw Error('无效端口')
  if (port !== undefined && !['start', 'restart', 'live'].includes(key))
    throw Error('该命令不支持 --port')
  if (foreground && key !== 'start') throw Error('仅 start 支持 --foreground')
  if (['start', 'stop', 'restart', 'status', 'live'].includes(key)) {
    if (dry || stdin || yes || json || filter || revision || offset || limit) throw Error('参数冲突')
    fs.mkdirSync(home, { recursive: true, mode: 0o700 })
    const info = await control(home, key, port === undefined ? undefined : Number(port), foreground)
    if (key === 'live') return output({ ok: true, simulation: true, data: info })
    if (key === 'status') {
      let data = []
      let events = 0
      let tasks = 0
      if (info?.running) {
        const send = await require('./server/runtime').serviceCall(home, 'core')
        const overview = await send({ action: 'monitor.overview', data: {} })
        events = overview.events
        tasks = overview.tasks
        data = overview.loops.map((loop) => {
          const collected = loop.inputs.reduce((sum, source) => sum + source.total, 0)
          const analyzed = loop.inputs.reduce((sum, source) => sum + source.consumed, 0)
          return {
            id: loop.id,
            name: loop.name,
            enabled: loop.enabled,
            scheduled: loop.scheduled,
            collected,
            analyzed,
            backlog: collected - analyzed,
            completed: loop.statuses.succeeded || 0,
            waiting: loop.statuses.waiting_hitl || 0,
            failed: loop.statuses.failed || 0,
            pending: (loop.statuses.pending || 0) + (loop.statuses.approved || 0),
          }
        })
      }
      return output({
        ok: true,
        home,
        ...info,
        simulation: false,
        events,
        tasks,
        data,
      })
    }
    return output({ ok: true, home, ...info })
  }
  if ((limit !== undefined || offset !== undefined) && action !== 'list') throw Error('仅 list 支持分页')
  if (key === 'daemon-logs') return output({ ok: true, data: recentLogs(home) })
  const store = open(home)
  const state = store.state()
  const reply = (data) => output({ ok: true, simulation: true, revision: state.revision, data })
  if (key === 'settings') {
    if (!action || action === 'get') return reply(store.settings())
    if (action !== 'update') throw Error('使用 settings get 或 settings update')
    return reply(store.configure(parse(stdin ? fs.readFileSync(0, 'utf8') : json), dry))
  }
  if (key === 'snapshot') return reply({ ...state, metrics: model.metrics(state) })
  if (key === 'init') return reply(model.metrics(state))
  if (key !== 'batch' && !Object.hasOwn(model.schema.actions, key))
    throw Error('未知命令，使用 okloop schema')
  if (action === 'list' || action === 'get') {
    if (port || stdin || json || dry || yes || revision || (action === 'get' && filter))
      throw Error('参数冲突')
    const list = key === 'metrics' ? model.metrics(state) : state[key]
    if (!list) throw Error('未知资源')
    if (action === 'get') {
      const row = list.find((x) => x.id === id)
      if (!row) throw Error('记录不存在')
      return reply(row)
    }
    const where = parse(filter || '{}')
    if (!where || Array.isArray(where) || typeof where !== 'object') throw Error('where 需要 JSON 对象')
    const start = Number(offset ?? 0),
      size = Number(limit ?? list.length)
    if (![start, size].every((v) => Number.isSafeInteger(v) && v >= 0))
      throw Error('分页参数应为非负整数')
    const rows = list.filter((row) => Object.entries(where).every(([k, v]) => row[k] === v))
    return output({
      ok: true,
      revision: state.revision,
      simulation: true,
      total: rows.length,
      data: rows.slice(start, start + size),
    })
  }
  if (filter || port || (stdin && json !== undefined)) throw Error('参数冲突')
  const data = parse(stdin ? fs.readFileSync(0, 'utf8') : (json ?? '{}'))
  const requests = key === 'batch' ? data : [{ resource: key, action, id, data }]
  if (!Array.isArray(requests)) throw Error('batch 需要 JSON 数组')
  if (!dry && !yes && requests.some((r) => r.action === 'delete')) throw Error('删除需要 --yes')
  const { results, revision: next } = store.write(requests, revision, dry)
  output({
    ok: true,
    simulation: true,
    dryRun: !!dry,
    revision: next,
    data: key === 'batch' ? results : results[0],
  })
}
function fail(e) {
  console.error(JSON.stringify({ ok: false, error: e.message }))
  process.exitCode = 1
}
main().catch(fail)
