'use strict'
// Read-only stdio tools. Never expose a generic command dispatcher.
module.exports = async function mcp(home) {
  const send = await require('./runtime').serviceCall(home, 'core')
  const allowed = [
    'flow.status',
    'items.list',
    'items.detail',
    'report.summary',
    'report.effects',
    'work.inbox',
  ]
  for await (const line of require('node:readline').createInterface({ input: process.stdin })) {
    let req
    const reply = (fields) =>
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req?.id ?? null, ...fields }) + '\n')
    try {
      req = JSON.parse(line)
      if (req.id === undefined) continue
      const p = req.params || {}
      if (req.method === 'initialize')
        reply({
          result: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'okloop', version: require('../../package.json').version },
          },
        })
      else if (req.method === 'ping') reply({ result: {} })
      else if (req.method === 'tools/list')
        reply({
          result: {
            tools: allowed.map((action) => ({
              name: action.replace('.', '_'),
              description:
                'Read OkLoop ' + action + ' with optional Loop ID (item ID for items_detail), epoch ms range',
              inputSchema: {
                type: 'object',
                properties: { id: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' } },
              },
            })),
          },
        })
      else if (req.method === 'tools/call' && allowed.some((a) => a.replace('.', '_') === p.name)) {
        const { id, from, to } = p.arguments || {}
        const data = await send({ action: p.name.replace('_', '.'), id, data: { from, to } })
        reply({ result: { content: [{ type: 'text', text: JSON.stringify(data) }] } })
      } else reply({ error: { code: -32601, message: 'Unknown method or tool' } })
    } catch (e) {
      reply({ error: { code: -32603, message: e.message } })
    }
  }
}
