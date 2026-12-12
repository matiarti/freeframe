import assert from 'node:assert'
import {
  applyComponentControls,
  BUTTON_CONTROLS,
  showFaIconConfig,
  EMAIL_BANNER_CONTROLS,
  emailBannerComponentKit,
  buttonComponentKit,
  findComponentRoot,
  normalizeComponentParts,
  resolveVariantStyles,
  serializeInstanceProps,
  parseInstanceProps,
} from './componentVariants.ts'
import { fillComponentSlot } from './componentStore.ts'
import { faIconClass, normalizeIconSlug } from './fontAwesome.ts'

const vals = { variant: 'secondary', size: 'sm', state: 'default', fullWidth: false, icon: true, iconName: 'check', label: 'Go' }
const { style, show } = resolveVariantStyles(BUTTON_CONTROLS, vals)
assert.equal(style['background-color'], 'var(--color-surface)')
assert.equal(style.height, 'calc(var(--space)*4)')
assert.ok(show.has('icon'))

const link = resolveVariantStyles(BUTTON_CONTROLS, { ...vals, variant: 'link', icon: false })
assert.equal(link.style['text-decoration'], 'underline')

const ser = serializeInstanceProps({ variant: 'primary', fullWidth: true, icon: true, iconName: 'check' })
assert.match(ser, /fullWidth/)
assert.match(ser, /iconName/)
const parsed = parseInstanceProps(ser, BUTTON_CONTROLS)
assert.equal(parsed.fullWidth, true)
assert.equal(parsed.icon, true)
assert.equal(parsed.iconName, 'check')

const doc = new DOMParser().parseFromString('<!doctype html><body></body>', 'text/html')
const slot = doc.createElement('a')
slot.setAttribute('data-pf-comp', 'c1')
const kit = buttonComponentKit()
fillComponentSlot(slot, kit.html)
assert.ok(findComponentRoot(slot)?.isSameNode(slot))
applyComponentControls(slot, kit.controls, { variant: 'primary', size: 'md', state: 'default', fullWidth: true, icon: true, iconName: 'user', label: 'Go' })
assert.equal(findComponentRoot(slot)?.style.width, '100%')
const icon = slot.querySelector('[data-pf-part="icon"]') as HTMLElement
assert.ok(icon && !icon.hidden)
assert.equal(icon.style.display, 'inline-block')
assert.match(icon.className, /fa-user/)
applyComponentControls(slot, kit.controls, { variant: 'primary', size: 'md', state: 'default', fullWidth: false, icon: true, iconStyle: 'regular', iconName: 'heart', label: 'Go' })
assert.match((slot.querySelector('[data-pf-part="icon"]') as HTMLElement).className, /fa-solid fa-heart/)
applyComponentControls(slot, kit.controls, { variant: 'primary', size: 'md', state: 'default', fullWidth: false, icon: true, iconStyle: 'regular', iconName: 'home', label: 'Go' })
assert.match((slot.querySelector('[data-pf-part="icon"]') as HTMLElement).className, /fa-solid fa-house/)
assert.equal(normalizeIconSlug('fa-home'), 'house')
assert.match(faIconClass('regular', 'home'), /fa-solid fa-house/)
assert.match(faIconClass('regular', 'message'), /fa-regular fa-message/)

const wrap = doc.createElement('div')
wrap.setAttribute('data-pf-comp', 'c2')
wrap.innerHTML = '<a data-pf-root href="#" style="color:#fff;background:green;padding:8px 16px"><span>Go</span></a>'
normalizeComponentParts(wrap, kit.html)
applyComponentControls(wrap, kit.controls, { variant: 'primary', size: 'md', state: 'default', fullWidth: false, icon: true, iconName: 'arrow-right', label: 'Go' })
const inner = wrap.querySelector('a')!
const ico = inner.querySelector('[data-pf-part="icon"]') as HTMLElement
assert.ok(ico && inner.contains(ico))
assert.ok(!wrap.querySelector(':scope > [data-pf-part="icon"]'))
assert.equal(ico.style.display, 'inline-block')

applyComponentControls(wrap, kit.controls, { variant: 'primary', size: 'md', state: 'default', fullWidth: false, icon: true, iconName: 'arrow-right', label: 'Go' })
const spin = inner.querySelector('[data-pf-part="spinner"]') as HTMLElement
assert.equal(spin.style.display, 'none')
applyComponentControls(wrap, kit.controls, { variant: 'primary', size: 'md', state: 'loading', fullWidth: false, icon: true, iconName: 'arrow-right', label: 'Go' })
assert.equal(spin.style.display, 'inline-flex')
assert.equal((inner.querySelector('[data-pf-part="icon"]') as HTMLElement).style.display, 'none')

const legacyControls = {
  ...BUTTON_CONTROLS,
  props: BUTTON_CONTROLS.props.map((p) => (p.key === 'label' ? { ...p, field: undefined } : p)) as typeof BUTTON_CONTROLS.props,
}
const legacySlot = doc.createElement('a')
fillComponentSlot(legacySlot, kit.html)
applyComponentControls(legacySlot, legacyControls, { ...vals, label: 'Sign up with this address' })
assert.equal(legacySlot.querySelector('[data-pf-field="f0"]')?.textContent, 'Sign up with this address')

const bannerKit = emailBannerComponentKit()
const bannerSlot = doc.createElement('div')
fillComponentSlot(bannerSlot, bannerKit.html)
applyComponentControls(bannerSlot, bannerKit.controls, {
  variant: 'default',
  showIcon: true,
  showTitle: true,
  showLink: true,
  iconStyle: 'regular',
  iconName: 'envelope',
  title: 'Sessions can be canceled',
  body: 'Cancellation & Refund Policy',
})
const titlePart = bannerSlot.querySelector('[data-pf-part="title"]') as HTMLElement
const bodyField = bannerSlot.querySelector('[data-pf-field="f0"]')
assert.notEqual(titlePart?.style.display, 'none', 'title part visible on default layout')
assert.equal(bannerSlot.querySelector('[data-pf-field="f1"]')?.textContent, 'Sessions can be canceled')
assert.equal(bodyField?.textContent, 'Cancellation & Refund Policy')
applyComponentControls(bannerSlot, bannerKit.controls, {
  variant: 'accent',
  showIcon: false,
  showTitle: false,
  showLink: false,
  iconStyle: 'regular',
  iconName: 'envelope',
  title: 'hidden',
  body: 'Accent body only',
})
assert.equal((bannerSlot.querySelector('[data-pf-part="title"]') as HTMLElement).style.display, 'none')
assert.equal(bannerSlot.querySelector('[data-pf-field="f0"]')?.textContent, 'Accent body only')

const legacyButtonControls = {
  ...BUTTON_CONTROLS,
  props: BUTTON_CONTROLS.props.filter((p) => p.key !== 'iconStyle'),
}
assert.equal(showFaIconConfig(legacyButtonControls, { icon: false }), false)
assert.equal(showFaIconConfig(legacyButtonControls, { icon: true }), true)

console.log('componentVariants tests passed')