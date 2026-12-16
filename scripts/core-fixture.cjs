const fs = require('node:fs')
module.exports = function (t) {
  const home = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'ok-core-'))
  const db = require('../lib/store').open(home)
  const agents = require('../lib/runner').runner(db.sql)
  const core = require('../lib/core').core(db.sql, agents)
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
