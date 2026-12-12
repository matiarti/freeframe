/** Keep in sync with src/componentVariants.ts EMAIL_BANNER_* (chat presets + set_component_controls). */
import { parse } from 'node-html-parser'

export const EMAIL_BANNER_MASTER_HTML = `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse">
<tr><td>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse">
<tr>
<td data-pf-root style="padding:calc(var(--space)*2);background:color-mix(in srgb, var(--color-primary) 8%, var(--color-surface));border:1px solid var(--color-border);border-radius:calc(var(--radius)*.5);font-family:var(--font-body);box-sizing:border-box">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse">
<tr>
<td data-pf-part="icon-cell" style="width:28px;vertical-align:top;padding-right:calc(var(--space)*2)">
<i data-pf-part="icon" class="fa-regular fa-envelope" aria-hidden="true" style="display:inline-block;font-size:1.25em;color:var(--color-primary)"></i>
</td>
<td style="vertical-align:top">
<p data-pf-part="title" style="margin:0 0 calc(var(--space)*1);font-family:var(--font-heading);font-weight:600;color:var(--color-text);font-size:1em;line-height:1.3"><span data-pf-field="f1">Banner title</span></p>
<p style="margin:0;color:var(--color-muted);line-height:1.5;font-size:0.9375em"><span data-pf-field="f0">Supporting copy for this banner.</span></p>
<p data-pf-part="link" style="margin:calc(var(--space)*2) 0 0"><a href="#" style="color:var(--color-primary);font-weight:500;text-decoration:none">Read more</a></p>
</td>
</tr>
</table>
</td>
</tr>
</table>
</td></tr>
</table>`

export const EMAIL_BANNER_CONTROLS = {
  preset: 'email-banner',
  props: [
    { key: 'variant', label: 'Layout', type: 'enum', group: 'Appearance', options: ['default', 'accent'], default: 'default' },
    { key: 'showIcon', label: 'Show icon', type: 'boolean', group: 'Content', default: true },
    { key: 'showTitle', label: 'Show title', type: 'boolean', group: 'Content', default: true },
    { key: 'showLink', label: 'Show link', type: 'boolean', group: 'Content', default: true },
    { key: 'iconStyle', label: 'Icon style', type: 'enum', group: 'Icon', options: ['regular', 'solid', 'light', 'thin', 'duotone', 'brands'], default: 'regular' },
    { key: 'iconName', label: 'Icon name', type: 'text', group: 'Icon', default: 'envelope' },
    { key: 'title', label: 'Title', type: 'text', group: 'Content', default: 'Banner title', field: 'f1' },
    { key: 'body', label: 'Body', type: 'text', group: 'Content', default: 'Supporting copy for this banner.', field: 'f0' },
  ],
  rules: [
    { when: { variant: 'default' }, style: { 'border-left': '', 'background-color': 'color-mix(in srgb, var(--color-primary) 8%, var(--color-surface))' } },
    { when: { variant: 'accent' }, hide: ['icon-cell', 'title', 'link'], style: { 'border-left': '4px solid var(--color-primary)', 'background-color': 'color-mix(in srgb, var(--color-primary) 10%, var(--color-surface))' } },
    { when: { showIcon: false }, hide: ['icon', 'icon-cell'] },
    { when: { showTitle: false }, hide: ['title'] },
    { when: { showLink: false }, hide: ['link'] },
  ],
}

function wrapBody(html) {
  return parse(`<root>${html}</root>`)
}

export function findEmailBannerRoot(wrapped) {
  const body = wrapped.querySelector('root')
  const marked = body.querySelector('[data-pf-root]')
  if (marked) return marked
  const field = body.querySelector('[data-pf-field]')
  if (field) {
    let el = field
    while (el && el.tagName !== 'ROOT') {
      if (el.tagName === 'TD' || (el.tagName === 'DIV' && /background/i.test(el.getAttribute('style') || ''))) return el
      el = el.parentNode
    }
    return field.parentNode
  }
  return body.firstChild
}

/** Add data-pf-root and optional banner parts without discarding existing copy/layout. */
export function mergeEmailBannerKitParts(html, kitHtml) {
  const doc = wrapBody(html)
  const kit = wrapBody(kitHtml)
  const root = findEmailBannerRoot(doc)
  if (!root) return html
  root.setAttribute('data-pf-root', '1')
  const prepend = []
  for (const part of ['icon-cell', 'icon', 'title', 'link']) {
    const template = kit.querySelector(`[data-pf-part="${part}"]`)
    if (!template) continue
    let existing = root.querySelector(`[data-pf-part="${part}"]`)
    if (!existing && part === 'icon') {
      const fa = root.querySelector('i[class*="fa-"]')
      if (fa) {
        fa.setAttribute('data-pf-part', 'icon')
        existing = fa
      }
    }
    if (!existing) prepend.push(template.outerHTML)
  }
  if (prepend.length) root.set_content(prepend.join('') + root.innerHTML)
  return doc.querySelector('root').innerHTML
}