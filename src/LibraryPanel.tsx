import { useEffect, useState, type ReactNode } from 'react'
import { useEditor, useValue } from 'tldraw'
import { Badge, Button, Text } from '@fluxui-dev/react'
import { ChevronRightIcon } from '@fluxui-dev/react/icons'
import { ComponentMasterEditor } from './ComponentMasterEditor'
import {
  attachComponentControls,
  componentStore,
  createButtonSystemComponent,
  createEmailButtonComponent,
  createEmailShellComponent,
  placeComponentOnFrame,
  useComponents,
} from './components'
import type { HtmlFrameShape } from './HtmlFrameShape'
import { TLShapeId } from 'tldraw'
import { inferComponentKitKind } from './componentKit'
import { looksLikeLegacyEmailButton, suggestBannerVariantForAccent, upgradeLegacyEmailButton } from './emailUpgrade'
import { defaultPropValues, type ComponentControls } from './componentVariants'
import {
  applyEmailTemplateToFrame,
  emailTemplateStore,
  listTemplateSections,
  saveFrameAsEmailTemplate,
  targetHtmlFrame,
  useEmailTemplates,
} from './emailTemplates'
import { bakeLogoForTemplate, brandStore } from './logos'
import { tokenStore } from './tokens'
import { defaultLayout, layoutFromMasterHtml, type ComponentLayout } from './componentLayout'
import { inspect, useInspect } from './inspect'
import { acknowledgeOpenComponent, useLibraryUiRev } from './libraryUi'

type LibTab = 'components' | 'templates'

export function LibraryPanel() {
  const editor = useEditor()
  const [lib, setLib] = useState<LibTab>('templates')
  useComponents()
  useEmailTemplates()
  const comps = componentStore.list()
  const templates = emailTemplateStore.list()
  const [open, setOpen] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [draftLayout, setDraftLayout] = useState<ComponentLayout>(() => defaultLayout())
  const [draftControls, setDraftControls] = useState<ComponentControls | undefined>(undefined)
  const [draftPropDefaults, setDraftPropDefaults] = useState<Record<string, string | boolean>>({})
  const libRev = useLibraryUiRev()

  const openComponentDraft = (html: string, layout?: ComponentLayout, controls?: ComponentControls) => {
    setDraft(html)
    setDraftLayout(layout ?? layoutFromMasterHtml(html, tokenStore.get()) ?? defaultLayout())
    setDraftControls(controls)
    setDraftPropDefaults(controls ? { ...defaultPropValues(controls), ...(controls.defaults || {}) } : {})
  }

  useEffect(() => {
    const id = acknowledgeOpenComponent()
    if (!id) return
    setLib('components')
    const c = componentStore.get(id)
    if (c) {
      setOpen(id)
      openComponentDraft(c.html, c.layout, c.controls)
    }
  }, [libRev])

  const enteredFrame = useInspect().frame
  const targetFrame = useValue(
    'library target frame',
    () => targetHtmlFrame(editor, enteredFrame),
    [editor, enteredFrame],
  )
  const frameId = enteredFrame ?? targetFrame?.id ?? null
  const canPlace = !!(targetFrame && !targetFrame.props.raw)

  const saveTemplate = () => {
    const id = targetFrame?.id
    if (!id) return
    const name = prompt('Template name', 'Email template') || ''
    if (name.trim()) saveFrameAsEmailTemplate(editor, id, name)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-1.5" data-testid="library-panel">
      <div className="flex gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5">
        <Button size="xs" className="h-7 flex-1" variant={lib === 'components' ? 'primary' : 'ghost'} onClick={() => { setLib('components'); setOpen(null) }}>
          Components
        </Button>
        <Button size="xs" className="h-7 flex-1" variant={lib === 'templates' ? 'primary' : 'ghost'} onClick={() => { setLib('templates'); setOpen(null) }}>
          Templates
        </Button>
      </div>

      <div className="flex flex-wrap gap-1">
        {lib === 'components' && (
          <>
            <Button
              size="xs"
              className="h-7 min-w-0 flex-1"
              variant="subtle"
              data-testid="new-button-system"
              onClick={() => {
                const id = createButtonSystemComponent('Button')
                const c = componentStore.get(id)!
                setLib('components')
                setOpen(id)
                openComponentDraft(c.html, c.layout, c.controls)
              }}
            >
              Web button
            </Button>
            <Button
              size="xs"
              className="h-7 min-w-0 flex-1"
              variant="subtle"
              data-testid="new-email-cta"
              onClick={() => {
                const id = createEmailButtonComponent('Email CTA')
                const c = componentStore.get(id)!
                setLib('components')
                setOpen(id)
                openComponentDraft(c.html, c.layout, c.controls)
              }}
            >
              Email CTA
            </Button>
            <Button
              size="xs"
              className="h-7 min-w-0 flex-1"
              variant="subtle"
              data-testid="new-email-shell"
              onClick={() => {
                const id = createEmailShellComponent('Email shell')
                const c = componentStore.get(id)!
                setLib('components')
                setOpen(id)
                openComponentDraft(c.html, c.layout, c.controls)
              }}
            >
              Email shell
            </Button>
          </>
        )}
        {lib === 'templates' && (
          <Button size="xs" className="h-7 flex-1" variant="subtle" data-testid="save-email-template" disabled={!targetFrame} onClick={saveTemplate}>
            Save from frame
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-0.5">
        {lib === 'components' && comps.length === 0 && (
          <Text size="sm" className="px-0.5 text-[11px] leading-snug text-zinc-500">
            Make a component in Layers, or New button for variant controls.
          </Text>
        )}
        {lib === 'templates' && templates.length === 0 && (
          <Text size="sm" className="px-0.5 text-[11px] leading-snug text-zinc-500">
            Save a frame as a template, then Apply on another frame.
          </Text>
        )}

        {lib === 'components' && (
          <div className="space-y-1" data-testid="components-panel">
            {comps.map((c) => (
              <LibRow
                key={c.id}
                id={c.id}
                name={c.name}
                hasVariants={!!c.controls}
                editing={open === c.id}
                draggableComp={c.id}
                onToggle={() => { if (open === c.id) setOpen(null); else { setOpen(c.id); openComponentDraft(c.html, c.layout, c.controls) } }}
                onPlace={canPlace && frameId ? () => placeComponentOnFrame(editor, frameId, c.id) : null}
                editor={open === c.id ? (
                  <ComponentMasterEditor
                    compId={c.id}
                    name={c.name}
                    draft={draft}
                    onDraft={setDraft}
                    layout={draftLayout}
                    onLayout={(next, html) => { setDraftLayout(next); setDraft(html) }}
                    controls={draftControls}
                    propDefaults={draftPropDefaults}
                    onPropDefaults={(vals) => {
                      setDraftPropDefaults(vals)
                      if (draftControls) setDraftControls({ ...draftControls, defaults: vals })
                    }}
                    onEnableVariants={() => {
                      attachComponentControls(c.id, 'preserve')
                      const next = componentStore.get(c.id)!
                      openComponentDraft(next.html, next.layout, next.controls)
                    }}
                    onReplaceVariants={() => {
                      attachComponentControls(c.id, 'replace', inferComponentKitKind(c.html, c.name) ?? 'button')
                      const next = componentStore.get(c.id)!
                      openComponentDraft(next.html, next.layout, next.controls)
                    }}
                    onUpgradeEmailCta={
                      looksLikeLegacyEmailButton(c.html, c.name)
                        ? () => {
                            upgradeLegacyEmailButton(c.id)
                            const next = componentStore.get(c.id)!
                            openComponentDraft(next.html, next.layout, next.controls)
                          }
                        : undefined
                    }
                    accentBannerHint={!!suggestBannerVariantForAccent(c.html, c.name)}
                    onSave={() => {
                      componentStore.upsert({
                        id: c.id,
                        name: c.name,
                        html: draft,
                        layout: draftLayout,
                        controls: draftControls ? { ...draftControls, defaults: draftPropDefaults } : undefined,
                      })
                      setOpen(null)
                    }}
                    onDelete={() => { componentStore.remove(c.id); setOpen(null) }}
                    onRename={(n) => componentStore.rename(c.id, n)}
                  />
                ) : null}
              />
            ))}
          </div>
        )}

        {lib === 'templates' && (
          <div className="space-y-1" data-testid="templates-panel">
            {templates.map((t) => {
              const sections = listTemplateSections(t.html)
              return (
                <LibRow
                  key={t.id}
                  id={t.id}
                  name={t.name}
                  subtitle={`${t.w}×${t.h}${sections.length ? ` · ${sections.map((s) => s.id).join(', ')}` : ''}`}
                  editing={open === t.id}
                  onToggle={() => { if (open === t.id) setOpen(null); else { setOpen(t.id); openComponentDraft(t.html) } }}
                  onApply={frameId ? () => applyEmailTemplateToFrame(editor, frameId, t.id) : null}
                  testApply={`apply-template-${t.id}`}
                  editor={open === t.id ? (
                    <ComponentMasterEditor
                      compId={t.id}
                      name={t.name}
                      draft={draft}
                      onDraft={setDraft}
                      layout={draftLayout}
                      onLayout={(next, html) => { setDraftLayout(next); setDraft(html) }}
                      onSave={() => {
                        const tokens = tokenStore.get()
                        const logo = brandStore.get().logo
                        emailTemplateStore.setHtml(t.id, bakeLogoForTemplate(draft, logo, { appearance: tokens.appearance }))
                        setOpen(null)
                      }}
                      onDelete={() => { emailTemplateStore.remove(t.id); setOpen(null) }}
                      onRename={(n) => emailTemplateStore.rename(t.id, n)}
                      injectComponents
                    />
                  ) : null}
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

function LibRow({
  id,
  name,
  subtitle,
  hasVariants,
  editing,
  onToggle,
  onApply,
  onPlace,
  editor,
  testApply,
  draggableComp,
}: {
  id: string
  name: string
  subtitle?: string
  hasVariants?: boolean
  editing: boolean
  onToggle: () => void
  onApply?: (() => void) | null
  onPlace?: (() => void) | null
  editor: ReactNode
  testApply?: string
  draggableComp?: string
}) {
  return (
    <article className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-900/30">
      <div className="flex min-h-[30px] items-center gap-1 px-1.5 py-0.5">
        <button
          type="button"
          aria-expanded={editing}
          aria-label={editing ? 'Collapse' : 'Expand'}
          className="flex size-6 shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
          onClick={onToggle}
        >
          <ChevronRightIcon className={`size-3.5 transition-transform ${editing ? 'rotate-90' : ''}`} />
        </button>
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left"
          draggable={!!draggableComp}
          onDragStart={(e) => {
            if (!draggableComp) return
            e.dataTransfer.setData('application/x-pf-comp', draggableComp)
            e.dataTransfer.effectAllowed = 'copy'
          }}
          onClick={onToggle}
        >
          <span className="font-mono text-[10px] text-zinc-500">{id}</span>
          <span className="ml-1.5 text-[11px] font-medium text-zinc-100">{name}</span>
        </button>
        {hasVariants != null && (
          <Badge size="sm" color={hasVariants ? 'blue' : 'gray'} className="!px-1 !py-0 text-[9px]">
            {hasVariants ? 'Variants' : 'HTML'}
          </Badge>
        )}
        {onPlace && (
          <Button size="xs" className="h-6 px-1.5" variant="ghost" data-testid={`place-${id}`} onClick={onPlace}>Place</Button>
        )}
        {onApply && (
          <Button size="xs" className="h-6 px-1.5" variant="ghost" data-testid={testApply} onClick={onApply}>Apply</Button>
        )}
      </div>
      {!editing && subtitle && (
        <p className="truncate px-2 pb-1 text-[10px] text-zinc-600">{subtitle}</p>
      )}
      {editing && <div className="border-t border-zinc-800 px-1.5 pb-1.5 pt-1">{editor}</div>}
    </article>
  )
}