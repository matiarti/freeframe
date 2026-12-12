import { useState, type ReactNode } from 'react'
import { Input, Select } from '@fluxui-dev/react'
import { ChevronDownIcon } from '@fluxui-dev/react/icons'
import {
  DEFAULT_FA_ICON_STYLE,
  FA_ICON_STYLES,
  faIconMarkup,
  faIconUsesSolidFallback,
  type FaIconStyle,
} from './fontAwesome'

/** Compact accordion — matches Design sidebar (`ShellAccordion`) spacing. */
export function LibAccordion({
  title,
  badge,
  children,
  defaultOpen = false,
}: {
  title: string
  badge?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-950/40">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-2 py-1 text-left hover:bg-zinc-900/50"
      >
        <ChevronDownIcon
          className={`size-3 shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-zinc-200">{title}</span>
        {badge}
      </button>
      {open && <div className="space-y-1.5 border-t border-zinc-800 px-2 py-1.5">{children}</div>}
    </section>
  )
}

export function LibSection({
  title,
  children,
  className = '',
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={['space-y-1', className].join(' ')}>
      <h4 className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{title}</h4>
      {children}
    </section>
  )
}

export function LibField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-x-2 gap-y-0">
      <span className="truncate text-[10px] leading-snug text-zinc-500">{label}</span>
      <div className="pf-lib-control min-w-0">{children}</div>
    </div>
  )
}

export function LibHint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={['text-[10px] leading-snug text-zinc-500', className].join(' ')}>{children}</p>
}

export function FaIconConfigField({
  style,
  name,
  onStyleChange,
  onNameChange,
  className = '',
}: {
  style: string
  name: string
  onStyleChange: (style: FaIconStyle) => void
  onNameChange: (name: string) => void
  className?: string
}) {
  const slug = name.trim() || 'arrow-right'
  const styleVal = FA_ICON_STYLES.some((s) => s.value === style) ? style : DEFAULT_FA_ICON_STYLE
  return (
    <div className={['space-y-1', className].join(' ')} data-testid="fa-icon-config-field">
      <LibField label="Icon style">
        <Select size="sm" className="w-full" value={styleVal} onValueChange={(v) => onStyleChange(v as FaIconStyle)}>
          {FA_ICON_STYLES.map((s) => (
            <Select.Option key={s.value} value={s.value}>{s.label}</Select.Option>
          ))}
        </Select>
      </LibField>
      <LibField label="Icon name">
        <Input
          size="sm"
          className="w-full font-mono text-[11px]"
          placeholder="arrow-right"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onBlur={(e) => onNameChange(e.target.value.trim() || 'arrow-right')}
        />
      </LibField>
      <LibHint className="mt-0.5">
        <span className="font-mono text-zinc-400">{faIconMarkup(styleVal, slug)}</span>
        {faIconUsesSolidFallback(styleVal, slug) && (
          <span className="block text-zinc-600">No free Regular glyph — rendered as Solid on the free CDN.</span>
        )}
      </LibHint>
    </div>
  )
}

/** @deprecated Use FaIconConfigField */
export function FaIconNameField(p: { value: string; onChange: (name: string) => void; className?: string }) {
  return (
    <FaIconConfigField
      className={p.className}
      style={DEFAULT_FA_ICON_STYLE}
      name={p.value}
      onStyleChange={() => {}}
      onNameChange={p.onChange}
    />
  )
}