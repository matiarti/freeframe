import assert from 'node:assert/strict'
import { scanMergeTags } from './emailMergeTags.ts'

const lint = scanMergeTags(
  [{ fid: 'f1', title: 'Welcome', html: '<p>Hi {{first_name}}</p><div data-pf-comp="c1" data-pf-props=\'{"label":"Go"}\'></div>' }],
  [{ id: 'c1', name: 'CTA', html: '<a href="{{cta_url}}">x</a>', controls: undefined } as any],
  { first_name: 'Name' },
)

assert.ok(lint.tags.some((t) => t.tag === 'first_name'))
assert.ok(lint.tags.some((t) => t.tag === 'cta_url'))
console.log('emailMergeTags tests passed')