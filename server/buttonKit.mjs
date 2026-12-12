/** Keep in sync with src/componentVariants.ts BUTTON_* (chat create_component preset). */

export const BUTTON_FA_ICONS = [
  'arrow-right',
  'check',
  'user',
  'envelope',
  'calendar-days',
  'phone',
  'heart',
  'star',
  'lock',
  'chevron-right',
]

export const BUTTON_MASTER_HTML = `<a data-pf-root href="#" style="display:inline-flex;align-items:center;justify-content:center;gap:calc(var(--space)*1);box-sizing:border-box;border:1px solid transparent;text-decoration:none;font-family:var(--font-body);font-weight:500;line-height:1;white-space:nowrap">
  <span data-pf-part="spinner" hidden aria-hidden="true" style="display:none;width:1em;height:1em;border:2px solid currentColor;border-right-color:transparent;border-radius:50%"></span>
  <i data-pf-part="icon" class="fa-regular fa-arrow-right" hidden aria-hidden="true" style="display:none;font-size:1em;width:1.25em;text-align:center;color:inherit"></i>
  <span data-pf-field="f0">Button</span>
</a>`

export const BUTTON_CONTROLS = {
  preset: 'button',
  props: [
    { key: 'variant', label: 'Variant', type: 'enum', group: 'Appearance', options: ['primary', 'secondary', 'soft', 'ghost', 'link'], default: 'primary' },
    { key: 'size', label: 'Size', type: 'enum', group: 'Appearance', options: ['sm', 'md', 'lg'], default: 'md' },
    { key: 'state', label: 'State', type: 'enum', group: 'State', options: ['default', 'hover', 'focus', 'loading', 'disabled'], default: 'default' },
    { key: 'fullWidth', label: 'Full width', type: 'boolean', group: 'Layout', default: false },
    { key: 'icon', label: 'Show icon', type: 'boolean', group: 'Content', default: false },
    { key: 'iconStyle', label: 'Icon style', type: 'enum', group: 'Content', options: ['regular', 'solid', 'light', 'thin', 'duotone', 'brands'], default: 'regular' },
    { key: 'iconName', label: 'Icon name', type: 'text', group: 'Content', default: 'arrow-right' },
    { key: 'label', label: 'Text', type: 'text', group: 'Content', default: 'Button', field: 'f0' },
  ],
  rules: [
    { when: { variant: 'primary' }, style: { 'background-color': 'var(--color-primary)', color: 'var(--color-primary-text)', 'border-color': 'transparent' } },
    { when: { variant: 'secondary' }, style: { 'background-color': 'var(--color-surface)', color: 'var(--color-text)', 'border-color': 'var(--color-border)' } },
    { when: { variant: 'soft' }, style: { 'background-color': 'color-mix(in srgb, var(--color-primary) 14%, transparent)', color: 'var(--color-primary)', 'border-color': 'transparent' } },
    { when: { variant: 'ghost' }, style: { 'background-color': 'transparent', color: 'var(--color-text)', 'border-color': 'transparent' } },
    { when: { variant: 'link' }, style: { 'background-color': 'transparent', color: 'var(--color-primary)', 'border-color': 'transparent', 'text-decoration': 'underline', padding: '0', height: 'auto', 'min-height': '0' } },
    { when: { size: 'sm' }, style: { height: 'calc(var(--space)*4)', 'font-size': '.875em', padding: '0 calc(var(--space)*2)', 'border-radius': 'calc(var(--radius)*.5)' } },
    { when: { size: 'md' }, style: { height: 'calc(var(--space)*5)', 'font-size': '1em', padding: '0 calc(var(--space)*3)', 'border-radius': 'calc(var(--radius)*.5)' } },
    { when: { size: 'lg' }, style: { height: 'calc(var(--space)*6)', 'font-size': '1.125em', padding: '0 calc(var(--space)*4)', 'border-radius': 'calc(var(--radius)*.5)' } },
    { when: { fullWidth: true }, style: { width: '100%' } },
    { when: { icon: true }, show: ['icon'] },
    { when: { icon: false }, hide: ['icon'] },
    { when: { state: 'loading' }, show: ['spinner'], hide: ['icon'] },
    { when: { state: 'disabled' }, style: { opacity: '0.45', 'pointer-events': 'none' } },
    { when: { state: 'focus' }, style: { outline: '2px solid var(--color-primary)', 'outline-offset': '2px' } },
  ],
}