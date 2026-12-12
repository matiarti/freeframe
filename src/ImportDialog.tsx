import { createContext, useContext, useRef, useState, type ReactNode } from 'react'
import { useEditor, createShapeId, useValue } from 'tldraw'
import { focusShapes, htmlFrames, nextKey } from './canvas'
import { addHtmlEntriesToCanvas, htmlFromFileList, htmlFromZip } from './importBulk'
import { harvestLogos } from './logos'
import { TOOLBAR_H } from './BrowserShape'
import { ArrowDownTrayIcon, ArrowUpTrayIcon, PlusIcon } from '@fluxui-dev/react/icons'
import { exportEmailSendFrames, exportHtmlFrames } from './frameDoc'
import { normalizeImportedEmailHtml } from './emailDocument'
import { useInspect } from './inspect'
import { exportTargetHtmlFrames } from './emailTemplates'
import { useBrand } from './logos'
import { useTokens } from './tokens'
import { Button, Callout, Heading, Input, Modal, Progress, Select, Text, Textarea } from '@fluxui-dev/react'

const sizes: Record<string, { label: string; w: number; h: number }> = {
  desktop: { label: 'Desktop · 1280 × 800', w: 1280, h: 800 },
  tablet: { label: 'Tablet · 820 × 1100', w: 820, h: 1100 },
  mobile: { label: 'Mobile · 390 × 844', w: 390, h: 844 },
  email: { label: 'Email · 600 × 900', w: 600, h: 900 },
  card: { label: 'Component · 520 × 380', w: 520, h: 380 },
}

type Mode = 'paste' | 'files'

type ImportCtx = {
  openImport: () => void
  newBrowser: () => void
}

const Ctx = createContext<ImportCtx | null>(null)

function useImportCtx() {
  const v = useContext(Ctx)
  if (!v) throw new Error('ImportProvider required')
  return v
}

export function ImportProvider({ children }: { children: ReactNode }) {
  const editor = useEditor()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('paste')
  const [title, setTitle] = useState('')
  const [html, setHtml] = useState('')
  const [size, setSize] = useState('desktop')
  const [bulkBusy, setBulkBusy] = useState(false)
  const [bulkPct, setBulkPct] = useState<number | null>(null)
  const [bulkMsg, setBulkMsg] = useState<string | null>(null)
  const [bulkErr, setBulkErr] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const filesRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const zipRef = useRef<HTMLInputElement>(null)

  function resetBulk() {
    setBulkBusy(false)
    setBulkPct(null)
    setBulkMsg(null)
    setBulkErr(null)
    setDrag(false)
  }

  function close() {
    setOpen(false)
    resetBulk()
    setHtml('')
    setTitle('')
  }

  function newBrowser() {
    const shapes = editor.getCurrentPageShapes()
    const right = shapes.length ? Math.max(...shapes.map((s) => s.x + ((s.props as any).w || 0))) : 0
    const top = shapes.length ? Math.min(...shapes.map((s) => s.y)) : 0
    const id = createShapeId()
    editor.createShape({ id, type: 'browser-frame', x: right + 60, y: top, props: { w: 1920, h: 1080 + TOOLBAR_H, fid: nextKey(editor, 'b'), url: '' } } as any)
    editor.select(id)
    focusShapes(editor, [id])
  }

  function addFrame() {
    if (!html.trim()) return
    const body = normalizeImportedEmailHtml(html, size)
    const frames = htmlFrames(editor)
    const right = frames.length ? Math.max(...frames.map((f) => f.x + f.props.w)) : 0
    const top = frames.length ? Math.min(...frames.map((f) => f.y)) : 0
    const { w, h } = sizes[size]!
    const id = createShapeId()
    editor.createShape({
      id, type: 'html-frame', x: right + 60, y: top,
      props: { w, h, title: title.trim() || 'Imported page', html: body, raw: true, digest: '', fid: nextKey(editor, 'f') },
    } as any)
    editor.select(id)
    focusShapes(editor, [id])
    harvestLogos(body, title.trim() || 'Imported page')
    close()
  }

  async function importEntries(entries: { path: string; html: string }[], hint: string) {
    if (!entries.length) {
      setBulkErr('No .html files found (root index.html is skipped).')
      return
    }
    setBulkErr(null)
    setBulkBusy(true)
    setBulkPct(0)
    setBulkMsg(`Importing ${entries.length} file${entries.length === 1 ? '' : 's'}…`)
    const sz = sizes[size]!
    try {
      await addHtmlEntriesToCanvas(editor, entries, sz, (done, total) => setBulkPct(Math.round((done / total) * 100)))
      setBulkMsg(`Added ${entries.length} frames from ${hint}.`)
      setTimeout(close, 600)
    } catch (e) {
      setBulkErr(e instanceof Error ? e.message : 'Import failed')
      setBulkBusy(false)
      setBulkPct(null)
    }
  }

  async function runFiles(files: FileList | File[] | null | undefined) {
    if (!files?.length) return
    await importEntries(await htmlFromFileList(files), 'selected files')
  }

  async function runZip(file: File | undefined) {
    if (!file) return
    await importEntries(await htmlFromZip(file), file.name)
  }

  async function onDrop(e: React.DragEvent) {
    e.preventDefault()
    setDrag(false)
    if (bulkBusy) return
    const z = [...e.dataTransfer.files].find((f) => f.name.toLowerCase().endsWith('.zip'))
    if (z) return runZip(z)
    await runFiles(e.dataTransfer.files)
  }

  const bulkZone = (
    <div
      onDragEnter={(e) => { e.preventDefault(); setDrag(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false) }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      className={`rounded-xl border border-dashed p-5 text-center transition-colors ${drag ? 'border-zinc-600 bg-zinc-900' : 'border-zinc-700 bg-zinc-950'}`}
    >
      <Text size="sm">Drop .html files, a folder, or a .zip export here</Text>
      <Text size="sm" variant="subtle" className="mt-1 block">
        Nested paths become frame names. Skips <code className="text-zinc-400">index.html</code>.
      </Text>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => filesRef.current?.click()}>Choose files…</Button>
        <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => folderRef.current?.click()}>Choose folder…</Button>
        <Button size="sm" variant="ghost" disabled={bulkBusy} onClick={() => zipRef.current?.click()}>Choose .zip…</Button>
      </div>
      <input ref={filesRef} type="file" className="hidden" accept=".html,.htm,text/html" multiple
        onChange={(e) => { void runFiles(e.target.files); e.target.value = '' }} />
      <input ref={folderRef} type="file" className="hidden" accept=".html,.htm,text/html" multiple webkitdirectory=""
        onChange={(e) => { void runFiles(e.target.files); e.target.value = '' }} />
      <input ref={zipRef} type="file" className="hidden" accept=".zip,application/zip"
        onChange={(e) => { void runZip(e.target.files?.[0]); e.target.value = '' }} />
      {bulkPct != null && <div className="mt-4 space-y-1"><Progress value={bulkPct} /><Text size="sm" variant="subtle">{bulkMsg}</Text></div>}
      {bulkMsg && bulkPct == null && !bulkBusy && <Callout className="mt-4 text-left" variant="success" text={bulkMsg} />}
      {bulkErr && <Callout className="mt-4 text-left" variant="danger" text={bulkErr} />}
    </div>
  )

  const modal = (
    <Modal open={open} onOpenChange={(v) => (v ? setOpen(true) : close())} className="w-[min(640px,92vw)] space-y-5">
      <div className="space-y-1">
        <Heading size="lg" level={2}>Import HTML</Heading>
        <Text size="sm" variant="subtle">
          Paste one page, or import many at once from files, a folder, or a zip.
        </Text>
      </div>
      <div className="flex gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
        <Button size="sm" className="flex-1" variant={mode === 'paste' ? 'primary' : 'ghost'} onClick={() => setMode('paste')}>Paste</Button>
        <Button size="sm" className="flex-1" variant={mode === 'files' ? 'primary' : 'ghost'} onClick={() => setMode('files')}>Files / folder / zip</Button>
      </div>
      <Select label="Frame size" value={size} onValueChange={setSize}>
        {Object.entries(sizes).map(([k, v]) => <Select.Option key={k} value={k}>{v.label}</Select.Option>)}
      </Select>
      {mode === 'paste' ? (
        <>
          <Input label="Name" placeholder="Pricing page" value={title} onChange={(e) => setTitle(e.target.value)} />
          <Textarea label="HTML" rows={10} placeholder="<!doctype html>…" value={html} onChange={(e) => setHtml(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close}>Cancel</Button>
            <Button variant="primary" disabled={!html.trim()} onClick={addFrame}>Add to canvas</Button>
          </div>
        </>
      ) : (
        <>
          {bulkZone}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={close} disabled={bulkBusy}>Close</Button>
          </div>
        </>
      )}
    </Modal>
  )

  return (
    <Ctx.Provider value={{
      openImport: () => { resetBulk(); setOpen(true) },
      newBrowser,
    }}
    >
      {children}
      {modal}
    </Ctx.Provider>
  )
}

export function ImportActions() {
  const { newBrowser, openImport } = useImportCtx()
  const editor = useEditor()
  const enteredFrame = useInspect().frame
  const tokens = useTokens()
  const brand = useBrand()
  const frames = useValue(
    'export html frames',
    () => exportTargetHtmlFrames(editor, enteredFrame),
    [editor, enteredFrame],
  )
  const canExport = frames.length > 0
  const [sendBusy, setSendBusy] = useState(false)

  return (
    <div className="flex flex-col gap-2">
      <Button size="sm" variant="subtle" className="w-full justify-start" icon={PlusIcon} onClick={newBrowser}>
        New browser
      </Button>
      <Button size="sm" variant="primary" className="w-full justify-start" icon={ArrowUpTrayIcon} onClick={openImport}>
        Import HTML
      </Button>
      <Button
        size="sm"
        variant="subtle"
        className="w-full justify-start"
        icon={ArrowDownTrayIcon}
        data-testid="export-html"
        disabled={!canExport}
        onClick={() => {
          if (canExport) exportHtmlFrames(frames.map((f) => f.props), tokens, brand.logo)
        }}
      >
        {frames.length > 1 ? `Export ${frames.length} frames (.zip)` : 'Export HTML'}
      </Button>
      <Button
        size="sm"
        variant="subtle"
        className="w-full justify-start"
        icon={ArrowDownTrayIcon}
        data-testid="export-email-send"
        disabled={!canExport || sendBusy}
        onClick={() => {
          if (!canExport) return
          setSendBusy(true)
          void exportEmailSendFrames(frames.map((f) => f.props), tokens, brand.logo).finally(() => setSendBusy(false))
        }}
      >
        {sendBusy ? 'Preparing…' : frames.length > 1 ? 'Export for send (.zip)' : 'Export for send'}
      </Button>
      {!canExport && (
        <Text size="sm" variant="subtle" className="px-0.5 text-[11px] leading-snug">
          Select one or more frames on the canvas, or open a frame in Layers, to export as HTML (zip when several).
        </Text>
      )}
    </div>
  )
}
