'use strict'

// An inbound role alone does not identify the owner of a conversation.
function author(owner, sender, role, proxy) {
  if (proxy || ['agent', 'assistant', 'system', 'tool', 'bot'].includes(String(role).toLowerCase()))
    return 'automated'
  if (!owner || sender == null || sender === '') return 'unknown'
  return String(sender) === owner ? 'self' : 'other'
}
const fields = `coalesce(json_extract(e.raw_json,'$.senderId'),json_extract(e.raw_json,'$.authorId')) senderId,
  json_extract(e.raw_json,'$.role') role,json_extract(e.raw_json,'$.tagFromLabel') proxy`
module.exports = { author, fields }
