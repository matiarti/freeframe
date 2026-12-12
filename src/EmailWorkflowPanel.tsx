import { useMemo, useState } from 'react'
import { useEditor, useValue, TLShapeId } from 'tldraw'
import { Button, Input, Select, Text } from '@fluxui-dev/react'
import { htmlFrames } from './canvas.ts'
import { componentStore } from './componentStore.ts'
import { componentUsageOnCanvas, orphanedComponentIds } from './componentUsage.ts'
import { exportTargetHtmlFrames, targetHtmlFrame } from './emailTemplates.ts'
import { DEFAULT_EMAIL_GLOSSARY } from './emailMergeGlossary.ts'
import { scanMergeTags } from './emailMergeTags.ts'
import {
  archiveDuplicateFrame,
  duplicateFrameGroups,
  listFrameComponentSlots,
  remixLocalePrefix,
  upsertIndexMapFrames,
  wrapFrameWithEmailShell,
  writeFrameSlotProps,
} from './emailFrameOps.ts'
import { emailProjectSettings, useEmailProjectSettings } from './emailProjectSettings.ts'
import { exportEmailSendFramesV2, type EspPreset } from './emailSendExport.ts'
import { useInspect } from './inspect.ts'
import { useBrand } from './logos.ts'
import { useTokens } from './tokens.ts'

export function EmailWorkflowPanel() {
  const editor = useEditor()
  const tokens = useTokens()
  const brand = useBrand()
  const settings = useEmailProjectSettings()
  const entered = useInspect().frame
  const frame = targetHtmlFrame(editor, entered)
  const [esp, setEsp] = useState<EspPreset>('generic')
  const [appearance, setAppearance] = useState<'live' | 'light' | 'dark'>('live')
  const [localeFrom, setLocaleFrom] = useState('EN · ')
  const [localeTo, setLocaleTo] = useState('ES · ')
  const [sendBusy, setSendBusy] = useState(false)

  const frames = useValue(
    'email merge scan',
    () => htmlFrames(editor).map((s) => ({ fid: s.props.fid, title: s.props.title, html: s.props.html })),
    [editor],
  )

  const glossary = useMemo(() => ({ ...DEFAULT_EMAIL_GLOSSARY, ...(settings.glossary || {}) }), [settings.glossary])
  const lint = useMemo(() => scanMergeTags(frames, componentStore.list(), glossary), [frames, glossary])
  const usage = useMemo(() => componentUsageOnCanvas(editor), [editor])
  const orphans = useMemo(() => orphanedComponentIds(editor, componentStore.list().map((c) => c.id)), [editor, usage])
  const dups = useMemo(() => duplicateFrameGroups(editor), [editor])

  const slots = useMemo(() => (frame ? listFrameComponentSlots(frame.props.html) : []), [frame?.props.html])

  const exportFrames = useValue(
    'email export frames',
    () => exportTargetHtmlFrames(editor, entered),
    [editor, entered],
  )

  const frameMeta = frame ? emailProjectSettings.frameMeta(frame.props.fid) : {}

  return (
    <div className="flex flex-col gap-3 text-xs">
      <section className="space-y-1.5">
        <Text className="text-[11px] font-medium text-zinc-300">Project email settings</Text>
        <Input
          size="sm"
          placeholder="Logo URL for ESP (optional)"
          value={settings.logoUrl || ''}
          onChange={(e: any) => emailProjectSettings.patch({ logoUrl: e.target.value })}
        />
      </section>

      {frame && (
        <section className="space-y-1.5 rounded-lg border border-zinc-800 p-2">
          <Text className="text-[11px] font-medium text-zinc-300">
            Frame {frame.props.fid} · {frame.props.title}
          </Text>
          <Input
            size="sm"
            placeholder="Subject line"
            value={frameMeta.subject || ''}
            onChange={(e: any) => emailProjectSettings.setFrameMeta(frame.props.fid, { ...frameMeta, subject: e.target.value })}
          />
          <Input
            size="sm"
            placeholder="Preheader"
            value={frameMeta.preheader || ''}
            onChange={(e: any) => emailProjectSettings.setFrameMeta(frame.props.fid, { ...frameMeta, preheader: e.target.value })}
          />
          <Button
            size="sm"
            variant="subtle"
            className="w-full"
            onClick={() => {
              if (frame) wrapFrameWithEmailShell(editor, frame.id)
            }}
          >
            Wrap with email shell
          </Button>
        </section>
      )}

      {slots.length > 0 && frame && (
        <section className="space-y-1.5">
          <Text className="text-[11px] font-medium text-zinc-300">Instance spreadsheet</Text>
          <div className="max-h-40 overflow-y-auto rounded border border-zinc-800">
            <table className="w-full text-[10px]">
              <thead className="sticky top-0 bg-zinc-900 text-zinc-400">
                <tr>
                  <th className="px-1 py-0.5 text-left">#</th>
                  <th className="px-1 py-0.5 text-left">Comp</th>
                  <th className="px-1 py-0.5 text-left">Props</th>
                </tr>
              </thead>
              <tbody>
                {slots.map((row) => (
                  <tr key={row.slotIndex} className="border-t border-zinc-800/80">
                    <td className="px-1 py-0.5 align-top">{row.slotIndex}</td>
                    <td className="px-1 py-0.5 align-top">{row.compName}</td>
                    <td className="px-1 py-0.5">
                      {Object.entries(row.props).map(([k, v]) => (
                        <div key={k} className="flex gap-1">
                          <span className="text-zinc-500">{k}</span>
                          <input
                            className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-1 text-zinc-200"
                            value={String(v)}
                            onChange={(e) => {
                              writeFrameSlotProps(editor, frame.id, row.slotIndex, { ...row.props, [k]: e.target.value }, row.overrides)
                            }}
                          />
                        </div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="space-y-1">
        <Text className="text-[11px] font-medium text-zinc-300">Merge tags ({lint.tags.length})</Text>
        {lint.tags.length === 0 && <Text variant="subtle">No {'{{tags}}'} found yet.</Text>}
        <ul className="max-h-28 space-y-0.5 overflow-y-auto text-[10px] text-zinc-400">
          {lint.tags.map((t) => (
            <li key={t.tag}>
              <code className="text-zinc-200">{'{{' + t.tag + '}}'}</code>
              {glossary[t.tag] ? ` — ${glossary[t.tag]}` : lint.unknownTags.includes(t.tag) ? ' — undocumented' : ''}
            </li>
          ))}
        </ul>
        {lint.hardcoded.length > 0 && (
          <Text variant="subtle" className="text-[10px]">
            Possible literals: {lint.hardcoded.map((h) => `${h.frame}:${h.snippet}`).join('; ')}
          </Text>
        )}
      </section>

      <section className="flex flex-wrap gap-1">
        <Button size="sm" variant="subtle" onClick={() => upsertIndexMapFrames(editor)}>
          Regenerate Index / Map
        </Button>
      </section>

      {dups.length > 0 && (
        <section className="space-y-1">
          <Text className="text-[11px] font-medium text-zinc-300">Duplicate titles</Text>
          {dups.map((g) => (
            <div key={g.title} className="rounded border border-amber-900/50 bg-amber-950/20 p-1.5">
              <Text className="text-[10px]">{g.title} ({g.shapes.map((s) => s.props.fid).join(', ')})</Text>
              <div className="mt-1 flex gap-1">
                {g.shapes.slice(1).map((s) => (
                  <Button
                    key={s.id}
                    size="sm"
                    variant="ghost"
                    onClick={() => archiveDuplicateFrame(editor, g.shapes[0].props.fid, s.props.fid)}
                  >
                    Drop {s.props.fid}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}

      {orphans.length > 0 && (
        <section className="space-y-1">
          <Text className="text-[11px] font-medium text-zinc-300">Unused masters</Text>
          <Text variant="subtle" className="text-[10px]">
            {orphans.join(', ')} (safe to archive from Library)
          </Text>
        </section>
      )}

      <section className="space-y-1.5 rounded-lg border border-zinc-800 p-2">
        <Text className="text-[11px] font-medium text-zinc-300">Export for send (v2)</Text>
        <Select size="sm" value={esp} onChange={(e: any) => setEsp(e.target.value)}>
          <option value="generic">Generic</option>
          <option value="mailchimp">Mailchimp</option>
          <option value="sendgrid">SendGrid</option>
          <option value="customerio">Customer.io</option>
        </Select>
        <Select size="sm" value={appearance} onChange={(e: any) => setAppearance(e.target.value)}>
          <option value="live">Current Foundation appearance</option>
          <option value="light">Force light tokens</option>
          <option value="dark">Force dark tokens</option>
        </Select>
        <Button
          size="sm"
          variant="primary"
          className="w-full"
          disabled={!exportFrames.length || sendBusy}
          data-testid="export-email-send-v2"
          onClick={() => {
            setSendBusy(true)
            void exportEmailSendFramesV2(exportFrames.map((f) => f.props), tokens, brand.logo, {
              esp,
              includeManifest: true,
              appearanceOverride: appearance === 'live' ? undefined : appearance,
            }).finally(() => setSendBusy(false))
          }}
        >
          {sendBusy ? 'Preparing…' : exportFrames.length > 1 ? `Export ${exportFrames.length} + manifest` : 'Export + manifest'}
        </Button>
      </section>

      <section className="space-y-1">
        <Text className="text-[11px] font-medium text-zinc-300">Locale remix</Text>
        <div className="flex gap-1">
          <Input size="sm" value={localeFrom} onChange={(e: any) => setLocaleFrom(e.target.value)} />
          <Input size="sm" value={localeTo} onChange={(e: any) => setLocaleTo(e.target.value)} />
        </div>
        <Button
          size="sm"
          variant="subtle"
          onClick={() => {
            remixLocalePrefix(editor, localeFrom, localeTo)
          }}
        >
          Rename frame titles
        </Button>
      </section>
    </div>
  )
}