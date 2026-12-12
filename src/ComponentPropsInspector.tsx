import { Input, Select, Switch } from '@fluxui-dev/react'
import type { ComponentControls, ComponentPropDef } from './componentVariants'
import { LibField } from './libraryChrome'

const HIDDEN_PROP_KEYS = new Set(['iconName', 'iconStyle'])

export function ComponentPropsInspector({
  controls,
  values,
  onChange,
  disabled,
  dense,
}: {
  controls: ComponentControls
  values: Record<string, string | boolean>
  onChange: (next: Record<string, string | boolean>) => void
  disabled?: boolean
  dense?: boolean
}) {
  const groups = new Map<string, ComponentPropDef[]>()
  for (const p of controls.props) {
    if (HIDDEN_PROP_KEYS.has(p.key)) continue
    const g = p.group || 'Properties'
    if (!groups.has(g)) groups.set(g, [])
    groups.get(g)!.push(p)
  }

  const set = (key: string, value: string | boolean) => onChange({ ...values, [key]: value })
  const groupGap = dense ? 'space-y-1' : 'space-y-1.5'

  return (
    <div className={groupGap} data-testid="component-props-inspector">
      {[...groups.entries()].map(([group, props], gi) => (
        <div key={group} className={gi > 0 ? 'border-t border-zinc-800/70 pt-1' : ''}>
          <div className="mb-0.5 text-[9px] font-medium uppercase tracking-wide text-zinc-600">{group}</div>
          <div className="space-y-0.5">
            {props.map((p) => {
              if (p.type === 'enum') {
                return (
                  <LibField key={p.key} label={p.label}>
                    <Select
                      size="sm"
                      className="w-full"
                      disabled={disabled}
                      value={String(values[p.key] ?? p.default)}
                      onValueChange={(v) => set(p.key, v)}
                    >
                      {p.options.map((o) => (
                        <Select.Option key={o} value={o}>{o}</Select.Option>
                      ))}
                    </Select>
                  </LibField>
                )
              }
              if (p.type === 'boolean') {
                const checked = values[p.key] === undefined ? !!p.default : !!values[p.key]
                return (
                  <div key={p.key} className="flex items-center justify-between gap-2 py-0.5">
                    <span className="text-[10px] text-zinc-500">{p.label}</span>
                    <Switch
                      disabled={disabled}
                      checked={checked}
                      onCheckedChange={(v) => set(p.key, !!v)}
                      aria-label={p.label}
                    />
                  </div>
                )
              }
              if (p.type === 'text' && p.field) {
                return null
              }
              return (
                <LibField key={p.key} label={p.label}>
                  <Input
                    size="sm"
                    className="w-full"
                    disabled={disabled}
                    value={String(values[p.key] ?? p.default)}
                    onChange={(e) => set(p.key, e.target.value)}
                  />
                </LibField>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}