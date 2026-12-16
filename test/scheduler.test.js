const test = require('node:test')
const assert = require('node:assert/strict')
const { nextAt, validate } = require('../lib/schedule')
test('fixed intervals retain phase, cron supports ranges, lists, steps and calendar boundaries', () => {
  const time = (s) => new Date(s).getTime()
  assert.equal(nextAt({ intervalMs: 1000 }, 4732, 200), 5200)
  const next = (cron, from) => nextAt({ cron }, time(from))
  assert.equal(next('*/15 8,10 * * 1-5', '2026-12-18T10:45:00'), time('2026-12-21T08:00:00'))
  assert.equal(next('0 0 29 2 *', '2026-12-18T10:45:00'), time('2028-02-29T00:00:00'))
  assert.equal(next('0 0 1 * 7', '2026-12-18T10:45:00'), time('2026-12-20T00:00:00'))
  for (const cron of ['0 0 31 2 *', '*/00 * * * *', '60 * * * *', 'bad'])
    assert.throws(() => nextAt({ cron }, Date.now()))
  const data = { name: 'test', command: 'true' }
  assert.equal(validate(data).enabled, false)
  for (const bad of [
    { retries: -1 },
    { intervalMs: 99 },
    { enabled: 'true' },
    { kind: 'agent' },
    { extra: 1 },
  ])
    assert.throws(() => validate({ ...data, ...bad }))
})
