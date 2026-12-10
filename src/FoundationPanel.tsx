import { useState } from 'react'
import { useEditor, useValue } from 'tldraw'
import { Button, Callout, Card, Heading, Input, Select, Separator, Text } from '@fluxui-dev/react'
import { brandStore, harvestLogos, useBrand } from './logos'
import { glass } from './glass'
import { Tokens, tokenStore, useTokens, defaultTokens } from './tokens'

const colorFields: [keyof Tokens, string][] = [
  ['colorBg', 'Background'], ['colorSurface', 'Surface'], ['colorText', 'Text'],
  ['colorMuted', 'Muted'], ['colorPrimary', 'Primary'], ['colorPrimaryText', 'On primary'], ['colorBorder', 'Border'],
]
const fontOptions: [string, string][] = [
  ["Georgia, 'Times New Roman', serif", 'Georgia (serif)'],
  ["system-ui, -apple-system, 'Segoe UI', sans-serif", 'System sans'],
  ["'Helvetica Neue', Arial, sans-serif", 'Helvetica / Arial'],
  ["ui-monospace, 'SF Mono', Menlo, monospace", 'Monospace'],
  ["'Trebuchet MS', sans-serif", 'Trebuchet'],
]

// Flux's Input sets appearance-none, which hides the native color/range controls; put them back.
const range = 'h-auto cursor-pointer appearance-auto border-0 p-0 shadow-none'
const swatch = 'h-8 w-full cursor-pointer appearance-auto p-0.5'

function LogoSection() {
  const editor = useEditor()
  const brand = useBrand()
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const rawSelected = useValue('raw frame selected', () => {
    const s = editor.getOnlySelectedShape()
    return s && s.type === 'html-frame' && (s as any).props.raw ? ((s as any).props as { html: string; title: string }) : null
  }, [editor])

  async function findInSelected() {
    if (!rawSelected) return
    setBusy(true); setMsg('')
    const n = await harvestLogos(rawSelected.html, rawSelected.title)
    setBusy(false)
    setMsg(n ? '' : 'No logo found in that frame.')
  }

  return (
    <>
      <Separator text="Logo" />
      <div className="space-y-2">
        <div className="flex h-16 items-center justify-center rounded-lg border border-zinc-200 bg-white p-2 dark:border-white/10">
          {brand.logo
            ? <img src={brand.logo.dataUri} alt={brand.logo.label} className="max-h-full max-w-full object-contain" />
            : <Text size="sm" variant="subtle">No logo yet</Text>}
        </div>
        {brand.logo && (
          <Text size="sm" variant="subtle">
            {brand.logo.kind === 'svg' ? 'SVG' : 'Image'} · {brand.logo.w}×{brand.logo.h}{brand.auto && brand.source ? ` · found in “${brand.source.slice(0, 28)}”` : ''}
          </Text>
        )}
        {brand.candidates.length > 1 && (
          <div className="flex flex-wrap gap-1.5">
            {brand.candidates.map((c) => (
              <Button key={c.dataUri} size="sm" square variant={brand.logo?.dataUri === c.dataUri ? 'primary' : 'filled'} aria-label={`Use logo ${c.id}: ${c.label}`} onClick={() => brandStore.choose(c)} className="!h-10 !w-12 !bg-white !p-1">
                <img src={c.dataUri} alt="" className="max-h-full max-w-full object-contain" />
              </Button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Button size="xs" variant="filled" loading={busy} disabled={!rawSelected} onClick={findInSelected}>Find in selected</Button>
          <Button size="xs" variant="ghost" disabled={!brand.logo} onClick={() => brandStore.clear()}>Remove</Button>
        </div>
        <Input type="file" size="sm" label="Upload logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" inputClassName="h-auto cursor-pointer"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setMsg((await brandStore.upload(f)) || ''); e.target.value = '' }} />
        {msg && <Callout variant="warning" text={msg} />}
        <Text size="sm" variant="subtle">Captured and imported pages are scanned for logos; the best one is applied automatically. Generated frames use it as {'{{logo}}'}.</Text>
      </div>
    </>
  )
}

export function FoundationPanel() {
  const t = useTokens()
  return (
    <Card
      size="sm"
      onPointerDown={(e) => e.stopPropagation()}
      className={`absolute left-3 top-14 z-300 max-h-[calc(100%-150px)] w-64 space-y-4 overflow-auto rounded-2xl ${glass}`}
    >
      <div className="flex items-center justify-between">
        <Heading size="lg">Foundation</Heading>
        <Button size="xs" variant="ghost" onClick={() => tokenStore.set(defaultTokens)}>Reset</Button>
      </div>

      <Separator text="Color" />
      <div className="grid grid-cols-2 gap-x-3 gap-y-3">
        {colorFields.map(([k, name]) => (
          <Input
            key={k}
            type="color"
            size="sm"
            label={name}
            value={t[k] as string}
            onChange={(e) => tokenStore.set({ [k]: e.target.value })}
            inputClassName={swatch}
          />
        ))}
      </div>

      <LogoSection />

      <Separator text="Typography" />
      {(['fontHeading', 'fontBody'] as const).map((k) => (
        <Select
          key={k}
          size="sm"
          label={k === 'fontHeading' ? 'Heading font' : 'Body font'}
          value={t[k]}
          onValueChange={(v) => tokenStore.set({ [k]: v })}
        >
          {fontOptions.map(([v, n]) => <Select.Option key={v} value={v}>{n}</Select.Option>)}
        </Select>
      ))}
      <Input type="range" size="sm" label={`Base size · ${t.baseSize}px`} min={12} max={22} value={t.baseSize}
        onChange={(e) => tokenStore.set({ baseSize: +e.target.value })} inputClassName={range} />

      <Separator text="Shape & space" />
      <Input type="range" size="sm" label={`Radius · ${t.radius}px`} min={0} max={32} value={t.radius}
        onChange={(e) => tokenStore.set({ radius: +e.target.value })} inputClassName={range} />
      <Input type="range" size="sm" label={`Spacing unit · ${t.space}px`} min={4} max={12} value={t.space}
        onChange={(e) => tokenStore.set({ space: +e.target.value })} inputClassName={range} />
    </Card>
  )
}
