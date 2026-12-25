const fs = require('node:fs')
module.exports = function (t) {
  const home = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ok-core-'))
  const db = require('../src/server/store').open(home)
  const agents = require('../src/server/runner').runner(db.sql)
  const core = require('../src/server/core').core(db.sql, agents)
  const call = (action, id, data) => core.command({ action, id, data })
  const create = (resource, data) => call(resource + '.create', undefined, data)
  t.after(async () => {
    core.stop()
    await agents.close()
    await core.drain()
    db.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  return { home, agents, core, call, create, sql: db.sql }
}
module.exports.flow = async function (t, program) {
  const f = module.exports(t)
  const { home, agents, create, core } = f
  const skill = await create('personal', { name: 'demo', root: home + '/skill', init: true })
  const source = await create('receiver', { name: 'demo', mode: 'push', ownerId: '7', enabled: true })
  const agent = agents.command({
    action: 'create',
    data: {
      name: 'mock',
      command: process.execPath,
      args: [
        '-e',
        "const p=JSON.parse(require('fs').readFileSync(0,'utf8').split('当前请求\\n').at(-1));const reply=x=>console.log(JSON.stringify(x));" +
          program,
      ],
      cwd: home,
    },
  })
  const config = {
    name: 'demo',
    sourceIds: [source.id],
    skillId: skill.id,
    analyzeAgent: agent.id,
    executeAgent: agent.id,
    evolveAgent: agent.id,
    requireApproval: false,
    evolveMinItems: 1,
  }
  const loop = await create('flow', config)
  return {
    ...f,
    skill,
    agent,
    source,
    config,
    loop,
    push: (text, id) => core.push(source.id, JSON.stringify({ text, id, senderId: 7 }), 'Bearer ' + source.token),
  }
}
