import type { ComponentControls } from './componentVariants.ts'

/** Outlook-safe CTA: real <a>, table cell, inline-block padding + mso-padding-alt (no flex / fixed height). */
export const EMAIL_BUTTON_MASTER_HTML = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
<tr>
<td data-pf-root align="center" style="border-radius:calc(var(--radius)*.5);background:var(--color-primary);text-align:center">
<a data-pf-part="cta" href="https://example.com" style="display:inline-block;padding:12px 24px;font-family:var(--font-body);font-size:16px;font-weight:600;line-height:1.25;color:var(--color-primary-text);text-decoration:none;border-radius:calc(var(--radius)*.5);mso-padding-alt:12px 24px">
<span data-pf-field="f0">Button label</span>
</a>
</td>
</tr>
</table>`

export const EMAIL_BUTTON_CONTROLS: ComponentControls = {
  preset: 'email-button',
  props: [
    { key: 'variant', label: 'Variant', type: 'enum', group: 'Appearance', options: ['primary', 'secondary', 'outline'], default: 'primary' },
    { key: 'size', label: 'Size', type: 'enum', group: 'Appearance', options: ['sm', 'md', 'lg'], default: 'md' },
    { key: 'fullWidth', label: 'Full width', type: 'boolean', group: 'Layout', default: false },
    { key: 'label', label: 'Label', type: 'text', group: 'Content', default: 'Button label', field: 'f0' },
    { key: 'href', label: 'Link URL', type: 'text', group: 'Content', default: 'https://example.com' },
  ],
  rules: [
    { when: { variant: 'primary' }, style: { 'background-color': 'var(--color-primary)' } },
    { when: { variant: 'secondary' }, style: { 'background-color': 'var(--color-surface)', border: '1px solid var(--color-border)' } },
    { when: { variant: 'outline' }, style: { 'background-color': 'transparent', border: '2px solid var(--color-primary)' } },
    { when: { fullWidth: true }, style: { width: '100%' } },
  ],
}

const footerStack = `display:block;width:100%;max-width:600px;margin:0 auto`

/** Wrapper for transactional emails — table layout, stacked footer, merge-friendly copy fields. */
export const EMAIL_SHELL_MASTER_HTML = `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;max-width:600px;margin:0 auto;border-collapse:collapse;font-family:var(--font-body);background:var(--color-bg);color:var(--color-text)">
<tr>
<td data-pf-part="preheader" style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;max-width:0;color:var(--color-bg)">
<span data-pf-field="f0">{{preheader}}</span>
</td>
</tr>
<tr>
<td data-pf-part="header" align="center" style="padding:24px 24px 16px">
<div data-pf-part="logo">{{logo}}</div>
</td>
</tr>
<tr>
<td data-pf-part="content" style="padding:0 24px 24px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse">
<tr>
<td data-pf-root style="padding:24px;background:var(--color-surface);border:1px solid var(--color-border);border-radius:calc(var(--radius)*.5)">
<div data-pf-part="body" data-pf-field="f1">{{body}}</div>
</td>
</tr>
</table>
</td>
</tr>
<tr>
<td data-pf-part="footer" style="padding:16px 24px 32px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse">
<tr>
<td align="center" style="${footerStack};padding:0 0 8px;font-size:13px;line-height:1.5;color:var(--color-muted)">
<span data-pf-field="f2">{{company_name}}</span>
</td>
</tr>
<tr>
<td align="center" style="${footerStack};padding:0 0 8px;font-size:12px;line-height:1.5;color:var(--color-muted)">
<span data-pf-field="f3">{{postal_address}}</span>
</td>
</tr>
<tr>
<td align="center" style="${footerStack};padding:0 0 4px;font-size:12px;line-height:1.6">
<a data-pf-part="unsubscribe" href="{{unsubscribe_url}}" style="color:var(--color-primary);text-decoration:underline">Unsubscribe</a>
<span style="color:var(--color-muted)"> · </span>
<a data-pf-part="preferences" href="{{preferences_url}}" style="color:var(--color-primary);text-decoration:underline">Email preferences</a>
</td>
</tr>
<tr>
<td align="center" style="${footerStack};padding:8px 0 0;font-size:11px;color:var(--color-muted)">
<span data-pf-field="f4">© {{year}} {{company_name}}</span>
</td>
</tr>
</table>
</td>
</tr>
</table>`

export const EMAIL_SHELL_CONTROLS: ComponentControls = {
  preset: 'email-shell',
  props: [
    { key: 'preheader', label: 'Preheader', type: 'text', group: 'Header', default: '{{preheader}}', field: 'f0' },
    { key: 'body', label: 'Body placeholder', type: 'text', group: 'Content', default: '{{body}}', field: 'f1' },
    { key: 'company', label: 'Company', type: 'text', group: 'Footer', default: '{{company_name}}', field: 'f2' },
    { key: 'address', label: 'Postal address', type: 'text', group: 'Footer', default: '{{postal_address}}', field: 'f3' },
    { key: 'legalLine', label: 'Copyright line', type: 'text', group: 'Footer', default: '© {{year}} {{company_name}}', field: 'f4' },
    { key: 'unsubscribeUrl', label: 'Unsubscribe URL', type: 'text', group: 'Footer', default: '{{unsubscribe_url}}' },
    { key: 'preferencesUrl', label: 'Preferences URL', type: 'text', group: 'Footer', default: '{{preferences_url}}' },
  ],
  rules: [],
}

export function emailButtonComponentKit() {
  return { html: EMAIL_BUTTON_MASTER_HTML, controls: EMAIL_BUTTON_CONTROLS }
}

export function emailShellComponentKit() {
  return { html: EMAIL_SHELL_MASTER_HTML, controls: EMAIL_SHELL_CONTROLS }
}

/** Frame starter: shell component slot + room for inner blocks (apply template or add slots in source). */
export function emailShellFrameStarter(shellComponentId: string): string {
  return `<div data-pf-comp="${shellComponentId}" style="width:100%"></div>`
}