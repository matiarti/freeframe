import { useEffect, useRef, useState } from 'react'
import { Button, Input, Text, Textarea } from '@fluxui-dev/react'
import { applyFoundationToMasterHtml, patchMasterStyle } from './componentEditor'
import { templateHtmlForLiveFrame, useBrand } from './logos'
import { annotate } from './inspect'
import { StyleInspector } from './styleInspector'
import { LayoutInspector } from './LayoutInspector'
import { ComponentPropsInspector } from './ComponentPropsInspector'
import { FaIconConfigField, LibAccordion, LibHint } from './libraryChrome'
import { DEFAULT_FA_ICON_STYLE } from './fontAwesome'
import { showFaIconConfig } from './componentVariants'
import { inferComponentKitKind } from './componentKit'
import { type ComponentLayout, mergeLayoutIntoMasterHtml } from './componentLayout'
import { applyComponentControls, type ComponentControls } from './componentVariants'
import { buildSrcDoc, stripScriptsForSandbox } from './frameDoc'
import { useTokens } from './tokens'
import { injectComponentSlots } from './componentStore'

const BLUE = '#3b82f6'

export function ComponentMasterEditor({
  compId,
  name,
  draft,
  onDraft,
  onSave,
  onDelete,
  onRename,
  injectComponents,
  layout,
  onLayout,
  controls,
  propDefaults,
  onPropDefaults,
  onEnableVariants,
  onReplaceVariants,
  onUpgradeEmailCta,
  accentBannerHint,
}: {
  compId: string
  name: string
  draft: string
  onDraft: (html: string) => void
  layout: ComponentLayout
  onLayout: (layout: ComponentLayout, html: string) => void
  controls?: ComponentControls
  propDefaults?: Record<string, string | boolean>
  onPropDefaults?: (values: Record<string, string | boolean>) => void
  onEnableVariants?: () => void
  onReplaceVariants?: () => void
  onUpgradeEmailCta?: () => void
  accentBannerHint?: boolean
  onSave: () => void
  onDelete: () => void
  onRename: (name: string) => void
  injectComponents?: boolean
}) {
  const tokens = useTokens()
  const brand = useBrand()
  const iframe = useRef<HTMLIFrameElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const [sel, setSel] = useState<number[]>([])
  const [hover, setHover] = useState<number | null>(null)
  const [ver, setVer] = useState(0)
  const previewHtml = injectComponents ? templateHtmlForLiveFrame(draft) : draft
  const marked = annotate(previewHtml)
  const logoOpts = { logo: brand.logo, appearance: tokens.appearance }
  const srcDoc = stripScriptsForSandbox(buildSrcDoc(marked, tokens, brand.logo, false))

  useEffect(() => { setSel([]); setHover(null) }, [compId])

  useEffect(() => {
    const doc = iframe.current?.contentDocument
    if (doc && controls && propDefaults) applyComponentControls(doc.body, controls, propDefaults)
  }, [controls, propDefaults, draft, ver])

  useEffect(() => {
    const el = layer.current
    const frame = iframe.current
    if (!el || !frame) return
    const at = (e: MouseEvent) => {
      const r = el.getBoundingClientRect()
      const k = r.width / el.offsetWidth || 1
      const hit = frame.contentDocument?.elementFromPoint((e.clientX - r.left) / k, (e.clientY - r.top) / k) as HTMLElement | null
      const n = hit?.closest('[data-pf]') as HTMLElement | null
      return n ? Number(n.dataset.pf) : null
    }
    const stop = (e: Event) => e.stopPropagation()
    const down = (e: PointerEvent) => {
      stop(e)
      if (e.button !== 0) return
      const i = at(e)
      setSel(i == null ? [] : e.shiftKey ? (sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]) : [i])
    }
    const move = (e: PointerEvent) => { stop(e); setHover(at(e)) }
    const leave = () => setHover(null)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    el.addEventListener('pointerup', stop)
    el.addEventListener('click', stop)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
      el.removeEventListener('pointerup', stop)
      el.removeEventListener('click', stop)
    }
  }, [sel, draft])

  const liveEl = (i: number) => iframe.current?.contentDocument?.querySelector(`[data-pf="${i}"]`) as HTMLElement | null

  const applyStyle = (prop: string, value: string) => {
    const r = patchMasterStyle(draft, sel, prop, value)
    onDraft(r.html)
    setSel(r.sel)
    setVer((v) => v + 1)
  }

  const applyFoundation = () => {
    const root = iframe.current?.contentDocument?.body
    if (!root) return
    const r = applyFoundationToMasterHtml(draft, sel, root, tokens)
    onDraft(r.html)
    setSel(r.sel)
    setVer((v) => v + 1)
  }

  const box = (i: number | null) => {
    if (i == null || !layer.current) return null
    const e = liveEl(i)
    if (!e) return null
    const layerR = layer.current.getBoundingClientRect()
    const r = e.getBoundingClientRect()
    return { left: r.left - layerR.left, top: r.top - layerR.top, width: r.width, height: r.height }
  }

  const one = sel.length === 1 ? liveEl(sel[0]) : null

  return (
    <div className="space-y-1.5" data-testid="component-master-editor">
      <div className="flex items-center gap-1">
        <Input
          size="sm"
          className="h-7 min-w-0 flex-1 text-xs"
          defaultValue={name}
          onBlur={(e) => { if (e.target.value !== name) onRename(e.target.value) }}
        />
        <Button size="xs" className="h-7" variant="primary" onClick={onSave}>Save</Button>
        <Button size="xs" className="h-7" variant="ghost" onClick={onDelete}>Del</Button>
      </div>

      <LibAccordion title="Preview" defaultOpen>
        <div className="relative overflow-hidden rounded border border-zinc-800 bg-white">
          <iframe
            ref={iframe}
            title={`Preview ${compId}`}
            sandbox="allow-same-origin"
            srcDoc={srcDoc}
            onLoad={(e) => {
              const doc = e.currentTarget.contentDocument
              if (doc) {
                if (injectComponents) injectComponentSlots(doc, logoOpts)
                else if (controls && propDefaults) applyComponentControls(doc.body, controls, propDefaults)
              }
              setVer((v) => v + 1)
            }}
            className="block h-24 w-full border-0"
          />
          <div ref={layer} className="absolute inset-0 cursor-default" style={{ pointerEvents: 'all' }}>
            {hover != null && !sel.includes(hover) && box(hover) && (
              <div style={{ position: 'absolute', ...box(hover)!, outline: `1px dashed ${BLUE}`, pointerEvents: 'none' }} />
            )}
            {sel.map((i) => box(i) && (
              <div key={i} style={{ position: 'absolute', ...box(i)!, outline: `2px solid ${BLUE}`, pointerEvents: 'none' }} />
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-1 pt-0.5">
          <Text size="sm" variant="subtle" className="text-[10px]">
            {sel.length ? `${sel.length} selected` : 'Click to select'}
          </Text>
          <Button size="xs" className="h-6" variant="ghost" data-testid="component-apply-foundation" onClick={applyFoundation}>
            Foundation
          </Button>
        </div>
      </LibAccordion>

      <LibAccordion
        title="Variants"
        defaultOpen={!!controls}
        badge={!controls ? <span className="text-[9px] text-amber-500/90">off</span> : undefined}
      >
        {onUpgradeEmailCta && (
          <div className="mb-1 space-y-1">
            <LibHint>This looks like a non-linked email button. Upgrade to the Outlook-safe email CTA kit (real href, table layout).</LibHint>
            <Button size="xs" className="h-6 w-full" variant="primary" data-testid="upgrade-email-cta" onClick={onUpgradeEmailCta}>
              Upgrade to email CTA
            </Button>
          </div>
        )}
        {accentBannerHint && (
          <LibHint className="mb-1">
            Accent banners are a variant on <strong>email-banner</strong> (set <code>variant: accent</code> on instances). Prefer one banner master (e.g. c12) instead of a duplicate component.
          </LibHint>
        )}
        {!controls && onEnableVariants && (
          <div className="space-y-1">
            <LibHint>
              {inferComponentKitKind(draft, name) === 'featured-icon'
                ? 'Adds icon name/style plus circle size and tone. Inline SVG will become a Font Awesome icon part.'
                : inferComponentKitKind(draft, name) === 'email-banner'
                  ? 'Adds layout (default/accent), icon/title/link toggles, and body copy fields.'
                  : inferComponentKitKind(draft, name) === 'email-button'
                  ? 'Adds label + href, Outlook-safe table CTA (real link, no flex).'
                  : inferComponentKitKind(draft, name) === 'email-shell'
                    ? 'Adds preheader, footer links, and merge-tag copy fields.'
                    : inferComponentKitKind(draft, name) === 'button'
                      ? 'Adds button variant, size, state, and optional icon props.'
                      : 'Name the component “email-banner”, “email-button”, etc., or we try to detect from HTML.'}
            </LibHint>
            <div className="flex gap-1">
              <Button size="xs" className="h-6 flex-1" variant="primary" data-testid="apply-component-kit" onClick={onEnableVariants}>
                Enable
              </Button>
              {onReplaceVariants && (
                <Button size="xs" className="h-6" variant="ghost" onClick={onReplaceVariants}>Template</Button>
              )}
            </div>
          </div>
        )}
        {controls && propDefaults && onPropDefaults && (
          <>
            <ComponentPropsInspector controls={controls} values={propDefaults} onChange={onPropDefaults} />
            {showFaIconConfig(controls, propDefaults) && (
              <FaIconConfigField
                className="mt-1 border-t border-zinc-800/60 pt-1"
                style={String(propDefaults.iconStyle ?? DEFAULT_FA_ICON_STYLE)}
                name={String(propDefaults.iconName ?? (controls.preset === 'featured-icon' ? 'envelope' : 'arrow-right'))}
                onStyleChange={(iconStyle) => onPropDefaults({ ...propDefaults, iconStyle })}
                onNameChange={(iconName) => onPropDefaults({ ...propDefaults, iconName })}
              />
            )}
          </>
        )}
      </LibAccordion>

      <LibAccordion title="Auto layout">
        <LayoutInspector layout={layout} tokens={tokens} onChange={(next) => onLayout(next, mergeLayoutIntoMasterHtml(draft, next, tokens))} />
      </LibAccordion>

      <LibAccordion title="Style" defaultOpen={sel.length > 0}>
        {sel.length === 0 ? (
          <LibHint>Select an element in the preview to edit colors and spacing.</LibHint>
        ) : (
          <StyleInspector sel={sel} ver={ver} el={one} tokens={tokens} onStyle={applyStyle} />
        )}
      </LibAccordion>

      <LibAccordion title="HTML source">
        <Textarea
          value={draft}
          onChange={(e) => { onDraft(e.target.value); setVer((v) => v + 1) }}
          rows={3}
          className="font-mono text-[10px]"
        />
      </LibAccordion>
    </div>
  )
}