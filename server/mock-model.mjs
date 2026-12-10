// Scripted stand-in for the Anthropic API so the whole tool loop can be exercised offline (MOCK=1).
let n = 0
const id = () => 'toolu_mock_' + ++n
const ok = '<section style="padding:calc(var(--space)*4);display:grid;gap:calc(var(--space)*2)"><h1 style="font-family:var(--font-heading);margin:0">Mock design</h1><p style="color:var(--color-muted);margin:0">{{T}}</p><button style="background:var(--color-primary);color:var(--color-primary-text);border:0;border-radius:var(--radius);padding:calc(var(--space)*1.5) calc(var(--space)*3);font:inherit">Action</button></section>'

export async function mockModel({ messages }) {
  const last = messages[messages.length - 1]
  const usage = (first) => ({ input_tokens: 400, output_tokens: 180, cache_creation_input_tokens: first ? 1200 : 0, cache_read_input_tokens: first ? 0 : 1200 })
  const toolResults = last.content.filter((b) => b.type === 'tool_result')
  if (toolResults.length) {
    const failed = toolResults.some((b) => b.is_error)
    const userText = [...messages].reverse().find((m) => m.role === 'user' && m.content.some((b) => b.type === 'text')).content.find((b) => b.type === 'text').text
    if (failed && /bad/i.test(userText)) // retry with a fixed frame after the validator said no
      return { stop_reason: 'tool_use', usage: usage(false), content: [{ type: 'tool_use', id: id(), name: 'create_frame', input: { title: 'Fixed after validator', html: ok.replace('{{T}}', 'fixed') } }] }
    return { stop_reason: 'end_turn', usage: usage(false), content: [{ type: 'text', text: failed ? 'That did not work: ' + toolResults.find((b) => b.is_error).content.slice(0, 80) : 'Done.' }] }
  }
  const text = last.content.find((b) => b.type === 'text').text
  const ask = text.split('\n\n[canvas]')[0]
  const selected = /selected: (\S+?)(,|\n|$)/.exec(text)?.[1]
  const browser = /browsers: (b\d+)/.exec(text)?.[1]
  const call = (name, input, say) => ({ stop_reason: 'tool_use', usage: usage(true), content: [{ type: 'text', text: say }, { type: 'tool_use', id: id(), name, input }] })
  if (/bad/i.test(ask)) return call('create_frame', { title: 'Hardcoded colors', html: '<p style="color:#ff0000;font-family:Inter">oops</p>' }, 'Trying a quick one.')
  if (/tweak/i.test(ask) && selected) return call('patch_frame', { id: selected, edits: [{ find: 'Mock design', replace: 'Tweaked design' }] }, 'Tweaking it.')
  if (/capture/i.test(ask) && browser) return call('capture_browser', { browser, mode: 'view' }, 'Capturing.')
  if (/read/i.test(ask) && selected) return call('read_frame', { id: selected, selector: 'h1' }, 'Let me look.')
  if (/make|create|design/i.test(ask)) return call('create_frame', { title: ask.slice(0, 40), html: ok.replace('{{T}}', ask.replace(/[<>&]/g, '')), width: 520, height: 380 }, 'Here is a first pass.')
  return { stop_reason: 'end_turn', usage: usage(true), content: [{ type: 'text', text: 'Tell me what to make or change.' }] }
}
