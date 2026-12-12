/** Keep in sync with src/componentVariants.ts FEATURED_ICON_* (chat create_component preset). */

export const FEATURED_ICON_MASTER_HTML = `<div data-pf-root style="display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;border-radius:50%;width:48px;height:48px;font-size:24px;line-height:1;background:color-mix(in srgb, var(--color-primary) 14%, transparent);color:var(--color-primary)">
  <i data-pf-part="icon" class="fa-regular fa-envelope" aria-hidden="true" style="display:inline-block;font-size:1em;width:1em;text-align:center;color:inherit"></i>
</div>`

export const FEATURED_ICON_CONTROLS = {
  preset: 'featured-icon',
  props: [
    { key: 'size', label: 'Size', type: 'enum', group: 'Appearance', options: ['sm', 'md', 'lg'], default: 'md' },
    { key: 'tone', label: 'Tone', type: 'enum', group: 'Appearance', options: ['primary', 'neutral', 'soft'], default: 'primary' },
    { key: 'iconStyle', label: 'Icon style', type: 'enum', group: 'Icon', options: ['regular', 'solid', 'light', 'thin', 'duotone', 'brands'], default: 'regular' },
    { key: 'iconName', label: 'Icon name', type: 'text', group: 'Icon', default: 'envelope' },
  ],
  rules: [
    { when: { size: 'sm' }, style: { width: '40px', height: '40px', 'font-size': '20px' } },
    { when: { size: 'md' }, style: { width: '48px', height: '48px', 'font-size': '24px' } },
    { when: { size: 'lg' }, style: { width: '56px', height: '56px', 'font-size': '28px' } },
    { when: { tone: 'primary' }, style: { 'background-color': 'color-mix(in srgb, var(--color-primary) 14%, transparent)', color: 'var(--color-primary)' } },
    { when: { tone: 'neutral' }, style: { 'background-color': 'var(--color-surface)', color: 'var(--color-text)', border: '1px solid var(--color-border)' } },
    { when: { tone: 'soft' }, style: { 'background-color': 'color-mix(in srgb, var(--color-text) 8%, transparent)', color: 'var(--color-text)' } },
    { when: {}, show: ['icon'] },
  ],
}