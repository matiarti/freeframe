import assert from 'node:assert'
import { componentStore } from './componentStore.ts'
import { buttonComponentKit } from './componentVariants.ts'
import { buildFrameExportHtml, exportEntryFilename, stripEditorMarkup } from './frameDoc.ts'
import { defaultTokens } from './tokens.ts'

const kit = buttonComponentKit()
componentStore.hydrate([{ id: 'c1', name: 'Button', html: kit.html, controls: kit.controls }])

const frame = `<p data-pf="0">Hi</p><div data-pf="1" data-pf-comp="c1" data-pf-override='{"f0":"Go"}'></div>`
const exported = buildFrameExportHtml(frame, { raw: false, tokens: defaultTokens, logo: null })
const doc = new DOMParser().parseFromString(exported, 'text/html')

assert.ok(doc.querySelector('style')?.textContent?.includes('--color-primary'), 'foundation css included')
assert.match(exported, /Go/)
assert.doesNotMatch(exported, /data-pf-comp="/)
assert.doesNotMatch(exported, /data-pf="/)

const rawDoc = new DOMParser().parseFromString(
  '<!doctype html><html><body><p data-pf="0">Captured</p></body></html>',
  'text/html',
)
stripEditorMarkup(rawDoc.documentElement)
assert.doesNotMatch(rawDoc.documentElement.outerHTML, /data-pf/)

const used = new Set<string>()
assert.equal(exportEntryFilename({ title: 'Pricing', fid: 'f2' }, used, false), 'Pricing.html')
assert.equal(exportEntryFilename({ title: 'Pricing', fid: 'f2' }, used, true), 'Pricing-f2.html')
assert.equal(exportEntryFilename({ title: 'Pricing', fid: 'f3' }, used, true), 'Pricing-f3.html')

console.log('frameExport tests passed')