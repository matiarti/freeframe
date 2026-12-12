import assert from 'node:assert'
import { componentStore } from './componentStore.ts'
import { buttonComponentKit } from './componentVariants.ts'
import { applyCopyToTemplateBody, applyTemplateHtml, collectFrameCopy } from './emailTemplates.ts'

const kit = buttonComponentKit()
componentStore.hydrate([{ id: 'c1', name: 'Button', html: kit.html, controls: kit.controls }])

const frameBody = `<p>Hello team</p><table width="100%"><tr><td><div data-pf-comp="c1" data-pf-override='{"f0":"Sign up with this address"}'></div></td></tr></table>`
const templateBody = `<p>Hi there</p><div data-pf-comp="c1"></div>`

const applied = applyTemplateHtml(`<body>${frameBody}</body>`, templateBody)
const appliedDoc = new DOMParser().parseFromString(applied, 'text/html')
const slot = appliedDoc.body.querySelector('[data-pf-comp="c1"]') as HTMLElement
assert.ok(slot, 'slot preserved')
assert.equal(slot.innerHTML.trim(), '', 'slot stays empty')
assert.equal(slot.getAttribute('data-pf-override'), '{"f0":"Sign up with this address"}')
assert.match(applied, /Hello team/)
assert.doesNotMatch(applied, /Hi there/)

const copy = collectFrameCopy(`<body>${frameBody}</body>`)
assert.ok(copy.includes('Sign up with this address'))

const mapped = applyCopyToTemplateBody(templateBody, collectFrameCopy(`<body>${frameBody}</body>`))
const tSlot = new DOMParser().parseFromString(`<body>${mapped}</body>`, 'text/html').body.querySelector('[data-pf-comp="c1"]')
assert.equal(tSlot?.getAttribute('data-pf-override'), '{"f0":"Sign up with this address"}')

console.log('emailTemplates tests passed')