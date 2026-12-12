import { Input, Text, Tooltip } from '@fluxui-dev/react'
import type { Tokens } from './tokens'

export const TOKEN_VARS: [keyof Tokens, string, string][] = [
  ['colorText', '--color-text', 'Text'], ['colorMuted', '--color-muted', 'Muted'], ['colorPrimary', '--color-primary', 'Primary'],
  ['colorPrimaryText', '--color-primary-text', 'On primary'], ['colorSurface', '--color-surface', 'Surface'], ['colorBg', '--color-bg', 'Background'], ['colorBorder', '--color-border', 'Border'],
]

export const STYLE_ROWS: [string, string, boolean][] = [
  ['color', 'Text color', true], ['background-color', 'Background', true], ['font-size', 'Font size', false], ['border-radius', 'Radius', false], ['padding', 'Padding', false], ['opacity', 'Opacity', false],
]

export function StyleInspector({
  sel,
  ver,
  el,
  tokens,
  onStyle,
}: {
  sel: number[]
  ver: number
  el: HTMLElement | null | undefined
  tokens: Tokens
  onStyle: (prop: string, value: string) => void
}) {
  if (!sel.length) {
    return <Text size="sm" variant="subtle">Click an element in the preview to edit styles.</Text>
  }

  return (
    <div className="space-y-2" data-testid="component-style-inspector">
      {el && el.children.length === 0 && (
        <Field label="Text">
          <Input
            key={`t-${sel.join()}-${ver}`}
            size="sm"
            defaultValue={el.textContent || ''}
            onBlur={(e) => { if (e.target.value !== (el.textContent || '')) onStyle('__text__', e.target.value) }}
            onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
          />
        </Field>
      )}
      {STYLE_ROWS.map(([prop, label, colors]) => {
        const inline = el?.style.getPropertyValue(prop) || ''
        const computed = el ? el.ownerDocument.defaultView?.getComputedStyle(el).getPropertyValue(prop) || '' : ''
        return (
          <Field key={prop} label={label}>
            <Input
              key={`${prop}-${sel.join()}-${ver}`}
              size="sm"
              placeholder={computed}
              defaultValue={inline}
              onBlur={(e) => { if (e.target.value.trim() !== inline) onStyle(prop, e.target.value) }}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
            />
            {colors && (
              <div className="mt-1 flex flex-wrap gap-1">
                {TOKEN_VARS.map(([k, v, name]) => (
                  <Tooltip key={v} content={`${name} · var(${v})`}>
                    <button
                      type="button"
                      aria-label={`${label}: ${name}`}
                      onClick={() => onStyle(prop, `var(${v})`)}
                      className="size-5 rounded-full border border-black/15 dark:border-white/25"
                      style={{ background: tokens[k] as string }}
                    />
                  </Tooltip>
                ))}
              </div>
            )}
          </Field>
        )
      })}
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <Text size="sm" variant="subtle" className="mb-0.5">{label}</Text>
      {children}
    </div>
  )
}