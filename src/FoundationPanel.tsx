import { useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useEditor, useValue } from 'tldraw'
import { Callout, Text } from '@fluxui-dev/react'
import { brandStore, harvestLogos, useBrand } from './logos'
import { type ColorPalette, Tokens, tokenStore, useFoundationPalettes, useTokens } from './tokens'

const colorFields: [keyof Tokens, string][] = [
  ['colorBg', 'Bg'], ['colorSurface', 'Surface'], ['colorText', 'Text'],
  ['colorMuted', 'Muted'], ['colorPrimary', 'Primary'], ['colorPrimaryText', 'On primary'], ['colorBorder', 'Border'],
]
const optionalColorFields: [keyof Tokens, string][] = [['colorEmailButtonFill', 'Email CTA fill (optional)']]
const fontOptions: [string, string][] = [
  ["Georgia, 'Times New Roman', serif", 'Georgia'],
  ["system-ui, -apple-system, 'Segoe UI', sans-serif", 'System'],
  ["'Helvetica Neue', Arial, sans-serif", 'Helvetica'],
  ["ui-monospace, 'SF Mono', Menlo, monospace", 'Mono'],
  ["'Trebuchet MS', sans-serif", 'Trebuchet'],
]

const shell =
  'bg-[#0a0a0a] text-zinc-100 border border-zinc-800/90 shadow-[0_16px_48px_rgba(0,0,0,0.45)]'
const card =
  'w-full rounded-lg border border-zinc-800 bg-[#141414] text-left transition-colors hover:bg-[#1a1a1a] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-600'
const cardOpen = 'ring-1 ring-zinc-600 bg-[#1a1a1a]'

function fontLabel(v: string) {
  return fontOptions.find(([val]) => val === v)?.[1] ?? 'Custom'
}

function SettingRow({
  label,
  value,
  trailing,
  open,
  onToggle,
  children,
}: {
  label: string
  value: string
  trailing: ReactNode
  open?: boolean
  onToggle?: () => void
  children?: ReactNode
}) {
  return (
    <div className="space-y-1">
      <div className={`${card} flex items-center gap-2 px-2.5 py-2 ${open ? cardOpen : ''}`}>
        <button
          type="button"
          className="min-w-0 flex-1 rounded text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-600"
          onClick={onToggle}
        >
          <div className="text-[10px] font-medium leading-none text-zinc-500">{label}</div>
          <div className="truncate text-[13px] font-semibold leading-tight text-white">{value}</div>
        </button>
        {trailing ? (
          <div className="shrink-0" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
            {trailing}
          </div>
        ) : null}
      </div>
      {open && children ? children : null}
    </div>
  )
}

function ColorDot({ color, sm }: { color: string; sm?: boolean }) {
  const s = sm ? 'h-5 w-5' : 'h-7 w-7'
  return <span className={`block ${s} rounded-full border border-zinc-700`} style={{ backgroundColor: color }} />
}

function PaletteStrip({ t }: { t: Tokens }) {
  const keys: (keyof Tokens)[] = ['colorBg', 'colorSurface', 'colorText', 'colorPrimary', 'colorBorder']
  return (
    <span className="flex -space-x-1">
      {keys.map((k) => (
        <ColorDot key={k} color={t[k] as string} sm />
      ))}
    </span>
  )
}

function LogoSection({ openKey, toggle }: { openKey: string | null; toggle: (k: string) => void }) {
  const editor = useEditor()
  const brand = useBrand()
  const fileRef = useRef<HTMLInputElement>(null)
  const darkFileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const rawSelected = useValue('raw frame selected', () => {
    const s = editor.getOnlySelectedShape()
    return s && s.type === 'html-frame' && (s as any).props.raw ? ((s as any).props as { html: string; title: string }) : null
  }, [editor])

  async function findInSelected() {
    if (!rawSelected) return
    setBusy(true)
    setMsg('')
    const n = await harvestLogos(rawSelected.html, rawSelected.title)
    setBusy(false)
    setMsg(n ? '' : 'No logo found.')
  }

  const value = brand.logo ? brand.logo.label.slice(0, 18) : 'None'
  const open = openKey === 'logo'

  return (
    <SettingRow
      label="Logo"
      value={value}
      open={open}
      onToggle={() => toggle('logo')}
      trailing={
        brand.logo ? (
          <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-md border border-zinc-700 bg-white p-0.5">
            <img src={brand.logo.dataUri} alt="" className="max-h-full max-w-full object-contain" />
          </span>
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-dashed border-zinc-700 text-[9px] text-zinc-600">—</span>
        )
      }
    >
      <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#101010] p-2">
        <div className="grid grid-cols-2 gap-1.5">
          <LogoPreviewSlot label="Light" bg="#f7f6f3" logo={brand.logo?.dataUri} empty="Main logo" />
          <LogoPreviewSlot
            label="Dark"
            bg="#0c0c0f"
            logo={brand.logo?.darkDataUri}
            empty={brand.logo ? 'Optional' : '—'}
          />
        </div>
        <Text size="sm" className="text-[10px] text-zinc-500">
          Frames use the dark file on dark foundation; otherwise the main logo.
        </Text>
        {brand.candidates.length > 1 && (
          <div className="flex flex-wrap gap-1">
            {brand.candidates.map((c) => (
              <button
                key={c.dataUri}
                type="button"
                aria-label={`Use logo ${c.id}`}
                onClick={() => brandStore.choose(c)}
                className={`flex h-8 w-9 items-center justify-center rounded border p-0.5 ${brand.logo?.dataUri === c.dataUri ? 'border-white bg-zinc-800' : 'border-zinc-700 bg-white'}`}
              >
                <img src={c.dataUri} alt="" className="max-h-full max-w-full object-contain" />
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-1">
          <MiniBtn disabled={!rawSelected || busy} onClick={findInSelected}>{busy ? '…' : 'Find'}</MiniBtn>
          <MiniBtn disabled={!brand.logo} onClick={() => brandStore.clear()}>Clear</MiniBtn>
          <MiniBtn onClick={() => fileRef.current?.click()}>Upload main</MiniBtn>
          <MiniBtn disabled={!brand.logo} onClick={() => darkFileRef.current?.click()}>Upload dark</MiniBtn>
          <MiniBtn disabled={!brand.logo?.darkDataUri} onClick={() => brandStore.clearDark()}>Clear dark</MiniBtn>
        </div>
        <input ref={fileRef} type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setMsg((await brandStore.upload(f)) || ''); e.target.value = '' }} />
        <input ref={darkFileRef} type="file" className="hidden" accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={async (e) => { const f = e.target.files?.[0]; if (f) setMsg((await brandStore.uploadDark(f)) || ''); e.target.value = '' }} />
        {msg && <Callout variant="warning" text={msg} />}
      </div>
    </SettingRow>
  )
}

function LogoPreviewSlot({ label, bg, logo, empty }: { label: string; bg: string; logo?: string; empty: string }) {
  return (
    <div>
      <div className="mb-0.5 text-[9px] font-medium uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="flex h-12 items-center justify-center rounded-md border border-zinc-800 p-1" style={{ background: bg }}>
        {logo
          ? <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
          : <Text size="sm" className="text-zinc-600 text-[10px]">{empty}</Text>}
      </div>
    </div>
  )
}

function MiniBtn({ children, onClick, disabled }: { children: ReactNode; onClick?: () => void; disabled?: boolean }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] text-zinc-400 disabled:opacity-40">
      {children}
    </button>
  )
}

export const foundationShell = shell

function themePreview(p: ColorPalette) {
  return { bg: p.colorBg, surface: p.colorSurface, text: p.colorText, primary: p.colorPrimary }
}

export function FoundationSettings() {
  const t = useTokens()
  const palettes = useFoundationPalettes()
  const [openKey, setOpenKey] = useState<string | null>(null)
  const toggle = (key: string) => setOpenKey((k) => (k === key ? null : key))

  const typoSummary = `${fontLabel(t.fontHeading)} · ${fontLabel(t.fontBody)} · ${t.baseSize}px`
  const layoutSummary = `${t.radius === 12 ? 'Default' : t.radius + 'px'} · ${t.space}px`

  return (
    <>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-0.5 py-0.5">
        <SettingRow
          label="Theme"
          value={t.appearance === 'dark' ? 'Dark foundation' : 'Light foundation'}
          open={openKey === 'theme'}
          onToggle={() => toggle('theme')}
          trailing={
            <span className="flex gap-0.5 rounded-md border border-zinc-700 p-0.5">
              <ThemeChip
                active={t.appearance === 'light'}
                label="Light"
                data-testid="foundation-theme-light"
                onClick={() => tokenStore.setAppearance('light')}
              />
              <ThemeChip
                active={t.appearance === 'dark'}
                label="Dark"
                data-testid="foundation-theme-dark"
                onClick={() => tokenStore.setAppearance('dark')}
              />
            </span>
          }
        >
          <div className="space-y-1.5 rounded-lg border border-zinc-800 bg-[#101010] p-2">
            <Text size="sm" className="text-[11px] text-zinc-500">
              Each theme keeps its own colors; typography and spacing are shared across light and dark.
            </Text>
            <div className="grid grid-cols-2 gap-1.5">
              <ThemeCard
                active={t.appearance === 'light'}
                title="Light"
                onClick={() => tokenStore.setAppearance('light')}
                preview={themePreview(palettes.light)}
              />
              <ThemeCard
                active={t.appearance === 'dark'}
                title="Dark"
                onClick={() => tokenStore.setAppearance('dark')}
                preview={themePreview(palettes.dark)}
              />
            </div>
          </div>
        </SettingRow>

        <SettingRow
          label="Palette"
          value={`${colorFields.length} tokens`}
          open={openKey === 'palette'}
          onToggle={() => toggle('palette')}
          trailing={<PaletteStrip t={t} />}
        >
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-zinc-800 bg-[#101010] p-1.5">
            {colorFields.map(([key, name]) => (
              <label key={key} className="flex cursor-pointer items-center gap-1.5 rounded px-1 py-1 hover:bg-zinc-900">
                <input
                  type="color"
                  value={t[key] as string}
                  onChange={(e) => tokenStore.set({ [key]: e.target.value })}
                  className="h-5 w-5 shrink-0 cursor-pointer appearance-auto border-0 bg-transparent p-0"
                />
                <span className="truncate text-[10px] text-zinc-400">{name}</span>
              </label>
            ))}
            {optionalColorFields.map(([key, name]) => {
              const val = t[key] as string | undefined
              return (
                <div key={key} className="col-span-2 flex items-center gap-1.5 rounded px-1 py-1 hover:bg-zinc-900">
                  <input
                    type="color"
                    value={val || t.colorPrimary}
                    onChange={(e) => tokenStore.set({ [key]: e.target.value })}
                    className="h-5 w-5 shrink-0 cursor-pointer appearance-auto border-0 bg-transparent p-0"
                  />
                  <span className="truncate text-[10px] text-zinc-400">{name}</span>
                  {val && (
                    <button type="button" className="ml-auto text-[9px] text-zinc-500 hover:text-zinc-300" onClick={() => tokenStore.set({ [key]: undefined })}>
                      Clear
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </SettingRow>

        <LogoSection openKey={openKey} toggle={toggle} />

        <SettingRow
          label="Typography"
          value={typoSummary}
          open={openKey === 'typo'}
          onToggle={() => toggle('typo')}
          trailing={<span className="text-xs text-zinc-500">Aa</span>}
        >
          <div className="space-y-1 rounded-lg border border-zinc-800 bg-[#101010] p-1.5">
            <FieldLabel>Heading</FieldLabel>
            <FontPicker value={t.fontHeading} onChange={(v) => tokenStore.set({ fontHeading: v })} />
            <FieldLabel>Body</FieldLabel>
            <FontPicker value={t.fontBody} onChange={(v) => tokenStore.set({ fontBody: v })} />
            <FieldLabel>Base {t.baseSize}px</FieldLabel>
            <RangeField min={12} max={22} value={t.baseSize} onChange={(v) => tokenStore.set({ baseSize: v })} compact />
          </div>
        </SettingRow>

        <SettingRow
          label="Layout"
          value={layoutSummary}
          open={openKey === 'layout'}
          onToggle={() => toggle('layout')}
          trailing={
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-zinc-500" aria-hidden>
              <path d="M6 6v6h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          }
        >
          <div className="space-y-1 rounded-lg border border-zinc-800 bg-[#101010] p-1.5">
            <FieldLabel>Radius {t.radius}px</FieldLabel>
            <RangeField min={0} max={32} value={t.radius} onChange={(v) => tokenStore.set({ radius: v })} compact />
            <FieldLabel>Spacing {t.space}px</FieldLabel>
            <RangeField min={4} max={12} value={t.space} onChange={(v) => tokenStore.set({ space: v })} compact />
          </div>
        </SettingRow>
      </div>

      <div className="shrink-0 border-t border-zinc-800 pt-2">
        <button
          type="button"
          onClick={() => tokenStore.resetPalette()}
          className="w-full rounded-lg border border-zinc-700 py-1.5 text-[11px] font-medium text-zinc-400 hover:bg-zinc-900"
        >
          Reset {t.appearance === 'dark' ? 'dark' : 'light'} defaults
        </button>
      </div>
    </>
  )
}

function FieldLabel({ children }: { children: ReactNode }) {
  return <span className="block px-0.5 text-[10px] text-zinc-600">{children}</span>
}

function FontPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-0.5">
      {fontOptions.map(([v, name]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`rounded px-1.5 py-0.5 text-[10px] ${value === v ? 'bg-zinc-700 text-white' : 'text-zinc-500 hover:bg-zinc-900'}`}
          style={{ fontFamily: v }}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

function ThemeChip({
  active,
  label,
  onClick,
  ...rest
}: {
  active: boolean
  label: string
  onClick: () => void
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${active ? 'bg-zinc-600 text-white' : 'text-zinc-500 hover:text-zinc-300'}`}
      {...rest}
    >
      {label}
    </button>
  )
}

function ThemeCard({
  active,
  title,
  preview,
  onClick,
}: {
  active: boolean
  title: string
  preview: { bg: string; surface: string; text: string; primary: string }
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-lg border p-2 text-left transition-colors ${active ? 'border-zinc-500 bg-zinc-800/80 ring-1 ring-zinc-600' : 'border-zinc-800 bg-zinc-950 hover:border-zinc-700'}`}
    >
      <div className="mb-1.5 overflow-hidden rounded-md border border-black/20" style={{ background: preview.bg }}>
        <div className="m-2 rounded border p-2" style={{ background: preview.surface, borderColor: preview.primary + '44' }}>
          <div className="h-1.5 w-8 rounded-full" style={{ background: preview.text }} />
          <div className="mt-1.5 h-4 w-full rounded" style={{ background: preview.primary, opacity: 0.9 }} />
        </div>
      </div>
      <span className="text-[11px] font-medium text-zinc-200">{title}</span>
    </button>
  )
}

function RangeField({
  min, max, value, onChange, compact,
}: { min: number; max: number; value: number; onChange: (v: number) => void; compact?: boolean }) {
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(+e.target.value)}
      className={`w-full cursor-pointer appearance-auto ${compact ? 'h-3' : ''}`}
    />
  )
}