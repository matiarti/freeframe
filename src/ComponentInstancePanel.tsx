import { useEffect, useMemo, useState } from 'react'
import { useEditor, useValue, TLShapeId } from 'tldraw'
import type { HtmlFrameShape } from './HtmlFrameShape'
import { Badge, Button, Input } from '@fluxui-dev/react'
import { ComponentPropsInspector } from './ComponentPropsInspector'
import { FaIconConfigField, LibField, LibHint, LibSection } from './libraryChrome'
import { DEFAULT_FA_ICON_STYLE } from './fontAwesome'
import { controlsMismatch } from './componentKit'
import { showFaIconConfig } from './componentVariants'
import {
  detachInstance,
  ensureComponentControls,
  instancePropValuesFromSource,
  syncFrameComponentInjection,
  resetInstanceField,
  setInstanceField,
  setInstanceProp,
  useComponents,
} from './components'
import { componentInstanceContext } from './componentInstance'
import { fieldDefaultText, orderedFieldIds, parseOverrides } from './componentFields'
import type { ComponentControls } from './componentVariants'
import { inspect, liveCompField, useInspect } from './inspect'
import { openComponentMaster } from './libraryUi'

function variantControls(controls: ComponentControls | undefined): ComponentControls | undefined {
  if (!controls) return undefined
  const props = controls.props.filter((p) => {
    if (p.key === 'iconName' || p.key === 'iconStyle') return false
    if (p.type === 'text' && p.field) return false
    return true
  })
  if (!props.length) return undefined
  return { ...controls, props }
}

function textFieldProps(controls: ComponentControls | undefined) {
  return controls?.props.filter((p): p is Extract<typeof p, { type: 'text' }> => p.type === 'text' && !!('field' in p && p.field)) ?? []
}

export function ComponentInstancePanel() {
  const editor = useEditor()
  const st = useInspect()
  useComponents()
  const ctx = componentInstanceContext(st)
  const instanceKey = ctx ? `${ctx.frame}:${ctx.slotIndex}:${ctx.compId}` : ''

  const overrides = useMemo(
    () => (ctx ? parseOverrides(ctx.slot.getAttribute('data-pf-override')) : {}),
    [ctx, st.ver],
  )

  const frameHtml = useValue(
    'frame html',
    () => {
      if (!ctx?.frame) return ''
      const s = editor.getShape(ctx.frame as TLShapeId) as HtmlFrameShape | undefined
      return s?.props.html ?? ''
    },
    [editor, ctx?.frame],
  )

  useEffect(() => {
    if (!ctx?.compId || !ctx.master) return
    const { html, name, controls } = ctx.master
    if (controls && !controlsMismatch(html, name, controls)) return
    if (!ensureComponentControls(ctx.compId)) return
    syncFrameComponentInjection(editor, ctx.frame, ctx.slotIndex)
  }, [ctx?.compId, ctx?.frame, ctx?.slotIndex, ctx?.master, editor])

  useEffect(() => {
    if (!ctx) return
    syncFrameComponentInjection(editor, ctx.frame, ctx.slotIndex)
  }, [ctx?.frame, ctx?.slotIndex, ctx?.compId, frameHtml, editor])

  if (!ctx || !ctx.master || !frameHtml) return null

  const { frame, slotIndex, compId, master } = ctx
  const instanceProps = master.controls
    ? instancePropValuesFromSource(frameHtml, slotIndex, master.controls)
    : {}
  const [propValues, setPropValues] = useState(instanceProps)
  useEffect(() => {
    setPropValues(instanceProps)
  }, [instanceKey, st.ver])
  const variants = variantControls(master.controls)
  const textProps = textFieldProps(master.controls)
  const textPropFields = new Set(textProps.map((p) => p.field!))
  const extraFields = orderedFieldIds(master.html).filter((fid) => !textPropFields.has(fid))
  const focusedField = ctx.compField && !textPropFields.has(ctx.compField) ? ctx.compField : null

  const patchProps = (patch: Record<string, string | boolean>) => {
    if (!master.controls) return
    setInstanceProp(editor, frame, slotIndex, master.controls, { ...instanceProps, ...patch })
  }

  const setTextProp = (key: string, value: string) => patchProps({ [key]: value })

  const faIconConfig = showFaIconConfig(master.controls, propValues)

  const hasContent = textProps.length > 0 || extraFields.length > 0

  return (
    <div className="space-y-2" data-testid="component-instance-panel" key={instanceKey}>
      <div className="flex flex-wrap items-center gap-1">
        <Badge size="sm" color="blue" className="max-w-full truncate">
          {compId} · {master.name}
        </Badge>
      </div>

      {variants && (
        <LibSection title="Variants">
          <ComponentPropsInspector
            dense
            controls={variants}
            values={propValues}
            onChange={(vals) => {
              setPropValues(vals)
              if (master.controls) patchProps(vals)
            }}
          />
          {faIconConfig && (
            <FaIconConfigField
              className="mt-1 border-t border-zinc-800/60 pt-1"
              style={String(propValues.iconStyle ?? DEFAULT_FA_ICON_STYLE)}
              name={String(propValues.iconName ?? 'arrow-right')}
              onStyleChange={(iconStyle) => {
                const next = { ...propValues, iconStyle }
                setPropValues(next)
                patchProps(next)
              }}
              onNameChange={(iconName) => {
                const next = { ...propValues, iconName }
                setPropValues(next)
                patchProps(next)
              }}
            />
          )}
        </LibSection>
      )}

      {hasContent && (
        <LibSection title="Content" className="border-t border-zinc-800/70 pt-2">
          <div className="space-y-0.5">
            {textProps.map((p) => {
              const focused = ctx.compField === p.field
              return (
                <LibField key={p.key} label={p.label}>
                  <Input
                    size="sm"
                    className={`w-full ${focused ? 'ring-1 ring-blue-500/60' : ''}`}
                    value={String(instanceProps[p.key] ?? p.default)}
                    onChange={(e) => setTextProp(p.key, e.target.value)}
                  />
                </LibField>
              )
            })}
            {extraFields.map((fid) => {
              const live = liveCompField(frame, slotIndex, fid)
              const defaultText = fieldDefaultText(master.html, fid)
              const display = overrides[fid] ?? live?.textContent ?? defaultText
              const overridden = overrides[fid] != null
              const focused = focusedField === fid
              return (
                <div key={fid} className="space-y-0.5">
                  <LibField label={fid}>
                    <Input
                      size="sm"
                      className={`w-full ${focused ? 'ring-1 ring-blue-500/60' : ''}`}
                      key={`${fid}-${st.ver}`}
                      defaultValue={display}
                      onBlur={(e) => {
                        if (e.target.value !== defaultText) setInstanceField(editor, frame, slotIndex, fid, e.target.value)
                        else if (overridden) resetInstanceField(editor, frame, slotIndex, fid)
                        inspect.bump()
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                    />
                  </LibField>
                  {overridden && (
                    <div className="flex justify-end">
                      <Button
                        size="xs"
                        variant="ghost"
                        className="h-5 px-1 text-[10px]"
                        onClick={() => { resetInstanceField(editor, frame, slotIndex, fid); inspect.bump() }}
                      >
                        Reset
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
            {focusedField && (
              <LibField label={focusedField}>
                <Input
                  key={`focus-${slotIndex}-${focusedField}-${st.ver}`}
                  size="sm"
                  className="w-full ring-1 ring-blue-500/60"
                  defaultValue={liveCompField(frame, slotIndex, focusedField)?.textContent || ''}
                  onBlur={(e) => {
                    const cur = liveCompField(frame, slotIndex, focusedField)?.textContent || ''
                    if (e.target.value !== cur) setInstanceField(editor, frame, slotIndex, focusedField, e.target.value)
                    inspect.bump()
                  }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
                />
              </LibField>
            )}
          </div>
        </LibSection>
      )}

      {!variants && !hasContent && (
        <LibHint>Click text inside the instance to override copy on this frame only.</LibHint>
      )}

      <LibHint className="border-t border-zinc-800/70 pt-1.5">Chat sees this instance — try &ldquo;make this primary&rdquo;.</LibHint>

      <div className="flex gap-1">
        <Button
          size="xs"
          className="h-7 flex-1"
          variant="subtle"
          data-testid="edit-component-master"
          onClick={() => openComponentMaster(compId)}
        >
          Edit master
        </Button>
        <Button size="xs" className="h-7" variant="ghost" onClick={() => detachInstance(editor, frame, slotIndex)}>
          Detach
        </Button>
      </div>
    </div>
  )
}

export function useComponentInstanceActive() {
  const st = useInspect()
  return !!componentInstanceContext(st)
}