import assert from 'node:assert'
import { mergeEmailButtonKitParts } from './componentKit.ts'
import { EMAIL_BUTTON_MASTER_HTML } from './emailComponentKits.ts'
import { applyComponentControls, defaultPropValues } from './componentVariants.ts'
import { emailButtonComponentKit } from './emailComponentKits.ts'

const legacy = `<span data-pf-root style="height:48px;display:inline-flex"><span data-pf-field="f0">Pay now</span></span>`
const merged = mergeEmailButtonKitParts(legacy, EMAIL_BUTTON_MASTER_HTML)
assert.match(merged, /data-pf-part="cta"/)
assert.match(merged, /Pay now/)
assert.match(merged, /<a /)

const kit = emailButtonComponentKit()
const doc = new DOMParser().parseFromString(`<!doctype html><body><div data-pf-comp="c1">${merged}</div></body>`, 'text/html')
const slot = doc.body.firstElementChild!
applyComponentControls(slot, kit.controls, { ...defaultPropValues(kit.controls), href: 'https://pay.example.com' })
const a = slot.querySelector('a[data-pf-part="cta"]') as HTMLAnchorElement
assert.ok(a?.getAttribute('href')?.startsWith('https://pay.example.com'))
assert.doesNotMatch(a?.getAttribute('style') || '', /(?:^|;)\s*height:\s*\d/)
assert.match(merged, /Pay now/)

console.log('emailComponentKits tests passed')