import assert from 'node:assert'
import { inferComponentKitKind, mergeFeaturedIconKitParts } from './componentKit.ts'
import { FEATURED_ICON_MASTER_HTML, FEATURED_ICON_CONTROLS, applyComponentControls } from './componentVariants.ts'

const BUTTON_SAMPLE = `<a data-pf-root href="#"><span data-pf-field="f0">Go</span></a>`
const BANNER_SAMPLE =
  `<div data-pf-root style="padding:24px"><table><tr><td><span data-pf-field="f0">Headline</span></td></tr></table></div>`

assert.equal(inferComponentKitKind('<div>x</div>', 'featured-icon'), 'featured-icon')
assert.equal(inferComponentKitKind(BUTTON_SAMPLE, 'Email hero'), 'button')
assert.equal(inferComponentKitKind(BUTTON_SAMPLE, 'cta'), 'button')
assert.equal(inferComponentKitKind(BANNER_SAMPLE, 'Banner'), 'email-banner')

const svgMaster = `<table><tr><td style="border-radius:50%;width:48px;height:48px;background:green"><svg width="24" viewBox="0 0 24 24"><path d="M0 0"/></svg></td></tr></table>`
assert.equal(inferComponentKitKind(svgMaster, 'email-icon'), 'featured-icon')
const merged = mergeFeaturedIconKitParts(svgMaster, FEATURED_ICON_MASTER_HTML)
assert.match(merged, /data-pf-root/)
assert.match(merged, /data-pf-part="icon"/)
assert.doesNotMatch(merged, /<svg/)

const doc = new DOMParser().parseFromString('<!doctype html><body><div data-pf-comp="c1">' + merged + '</div></body>', 'text/html')
const slot = doc.body.firstElementChild!
applyComponentControls(slot, FEATURED_ICON_CONTROLS, { size: 'md', tone: 'primary', iconStyle: 'regular', iconName: 'message' })
const icon = slot.querySelector('[data-pf-part="icon"]') as HTMLElement
assert.match(icon.className, /fa-regular fa-message/)

console.log('componentKit.test ok')