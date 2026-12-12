import { Button, Input, Select } from '@fluxui-dev/react'
import {
  alignmentFromGrid,
  gridFromAlignment,
  type ComponentLayout,
  type SizeMode,
} from './componentLayout'
import type { Tokens } from './tokens'
import { spaceCSSValue } from './foundationApply'
import { LibField } from './libraryChrome'

function SizeRow({
  label,
  mode,
  px,
  onChange,
}: {
  label: string
  mode: SizeMode
  px?: number
  onChange: (mode: SizeMode, px?: number) => void
}) {
  return (
    <LibField label={label}>
      <div className="flex gap-1">
        <Select
          size="sm"
          className="min-w-0 flex-1 w-full"
          value={mode}
          onValueChange={(v) => onChange(v as SizeMode, px)}
        >
          <Select.Option value="hug">Hug</Select.Option>
          <Select.Option value="fill">Fill</Select.Option>
          <Select.Option value="fixed">Fixed</Select.Option>
        </Select>
        {mode === 'fixed' && (
          <Input
            size="sm"
            className="w-12"
            type="number"
            min={0}
            value={px ?? ''}
            onChange={(e) => onChange('fixed', Number(e.target.value) || 0)}
          />
        )}
      </div>
    </LibField>
  )
}

export function LayoutInspector({
  layout,
  tokens,
  onChange,
}: {
  layout: ComponentLayout
  tokens: Tokens
  onChange: (next: ComponentLayout) => void
}) {
  const set = (patch: Partial<ComponentLayout>) => onChange({ ...layout, ...patch })
  const gridSel = gridFromAlignment(layout.distribute, layout.cross)

  return (
    <div className="space-y-1.5" data-testid="layout-inspector">
      <div className="flex gap-0.5">
        {(['horizontal', 'vertical', 'none'] as const).map((flow) => (
          <Button
            key={flow}
            size="xs"
            className="h-6 flex-1 capitalize"
            variant={layout.flow === flow ? 'primary' : 'ghost'}
            onClick={() => set({ flow })}
          >
            {flow === 'none' ? 'None' : flow.slice(0, 3)}
          </Button>
        ))}
      </div>

      <SizeRow label="Width" mode={layout.width} px={layout.widthPx} onChange={(width, widthPx) => set({ width, widthPx })} />
      <SizeRow label="Height" mode={layout.height} px={layout.heightPx} onChange={(height, heightPx) => set({ height, heightPx })} />

      {layout.flow !== 'none' && (
        <>
          <LibField label="Align">
            <div className="grid w-14 grid-cols-3 gap-px rounded border border-zinc-700 p-px">
              {Array.from({ length: 9 }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Align ${i + 1}`}
                  className={`size-4 rounded-[2px] ${gridSel === i ? 'bg-blue-500' : 'bg-zinc-800 hover:bg-zinc-700'}`}
                  onClick={() => set({ ...alignmentFromGrid(i), gap: layout.gap === 'auto' ? layout.gap : layout.gap })}
                />
              ))}
            </div>
          </LibField>

          <LibField label="Gap">
            <div className="flex gap-1">
              <Button
                size="xs"
                className="h-6 px-2"
                variant={layout.gap === 'auto' ? 'primary' : 'ghost'}
                onClick={() => set({ gap: layout.gap === 'auto' ? '' : 'auto', distribute: 'space-between' })}
              >
                Auto
              </Button>
              <Input
                size="sm"
                className="min-w-0 flex-1 w-full"
                placeholder={spaceCSSValue(tokens.space * 2, tokens.space) ?? 'calc(var(--space)*2)'}
                value={layout.gap === 'auto' ? '' : layout.gap}
                disabled={layout.gap === 'auto'}
                onChange={(e) => set({ gap: e.target.value })}
              />
            </div>
          </LibField>
        </>
      )}

      <div className="grid grid-cols-2 gap-1">
        <LibField label="Pad H">
          <Input size="sm" className="w-full" placeholder="var(--space)" value={layout.paddingX} onChange={(e) => set({ paddingX: e.target.value })} />
        </LibField>
        <LibField label="Pad V">
          <Input size="sm" className="w-full" placeholder="0" value={layout.paddingY} onChange={(e) => set({ paddingY: e.target.value })} />
        </LibField>
      </div>
    </div>
  )
}