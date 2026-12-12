import { useEffect, useRef, useState } from 'react'
import { useEditor, useValue } from 'tldraw'
import { Badge } from '@fluxui-dev/react'
import { CubeIcon, EnvelopeIcon, RectangleStackIcon, SwatchIcon } from '@fluxui-dev/react/icons'
import { APP_NAME } from './appMeta'
import { FoundationSettings } from './FoundationPanel'
import { LibraryPanel } from './LibraryPanel'
import { LayersPanel } from './LayersPanel'
import { useInspect } from './inspect'
import { getPendingOpenComponent, useLibraryUiRev } from './libraryUi'
import { ShellAccordion, ShellCollapsedIcon, ShellSegmentTab, ShellSidebar } from './shellChrome'
import { PageListPanel, SidebarActionBar } from './CanvasMenuBar'
import { CanvasToolsPanel } from './CanvasTools'
import { EmailWorkflowPanel } from './EmailWorkflowPanel.tsx'

type Tab = 'foundation' | 'library' | 'layers'

const tabs: { id: Tab; label: string; icon: typeof SwatchIcon }[] = [
  { id: 'foundation', label: 'Foundation', icon: SwatchIcon },
  { id: 'library', label: 'Library', icon: CubeIcon },
  { id: 'layers', label: 'Layers', icon: RectangleStackIcon },
]

export function LeftShell({
  collapsed,
  onToggleCollapsed,
}: {
  collapsed: boolean
  onToggleCollapsed: () => void
}) {
  const editor = useEditor()
  const currentPageName = useValue('current page name', () => editor.getCurrentPage()?.name ?? 'Page', [editor])
  const [tab, setTab] = useState<Tab>('foundation')
  const frame = useInspect().frame
  const entered = useRef<string | null>(null)
  const libRev = useLibraryUiRev()

  useEffect(() => {
    if (frame && frame !== entered.current) setTab('layers')
    entered.current = frame
  }, [frame])

  useEffect(() => {
    if (getPendingOpenComponent()) setTab('library')
  }, [libRev])

  const pickTab = (next: Tab) => {
    setTab(next)
    if (collapsed) onToggleCollapsed()
  }

  return (
    <ShellSidebar
      side="left"
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
      title={APP_NAME}
      testId="design-sidebar"
      collapsedStrip={
        <>
          <ShellCollapsedIcon label="Foundation" active={tab === 'foundation'} icon={SwatchIcon} onClick={() => pickTab('foundation')} />
          <ShellCollapsedIcon label="Library" active={tab === 'library'} icon={CubeIcon} onClick={() => pickTab('library')} />
          <ShellCollapsedIcon label="Layers" active={tab === 'layers'} icon={RectangleStackIcon} onClick={() => pickTab('layers')} />
          <ShellCollapsedIcon label="Email workflow" icon={EnvelopeIcon} onClick={onToggleCollapsed} />
        </>
      }
    >
      <SidebarActionBar />

      <ShellAccordion title="Canvas" meta={currentPageName}>
        <PageListPanel />
        <div className="mt-2 border-t border-zinc-800/80 pt-2">
          <CanvasToolsPanel />
          <p className="mt-1.5 px-0.5 text-[10px] leading-snug text-zinc-500">
            Select frames, then <span className="text-zinc-400">⌘S</span> to group into a section.{' '}
            <span className="text-zinc-400">⌘\</span> toggles both sidebars.
          </p>
        </div>
      </ShellAccordion>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800/80 bg-zinc-900/35 p-2">
        <div className="mb-1.5 flex items-center gap-1">
          <div
            role="tablist"
            aria-label="Design panels"
            className="flex min-w-0 flex-1 gap-0.5 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
          >
            {tabs.map(({ id, label, icon }) => (
              <ShellSegmentTab key={id} active={tab === id} label={label} icon={icon} onClick={() => setTab(id)} />
            ))}
          </div>
          {frame && tab !== 'layers' && (
            <button type="button" className="shrink-0" onClick={() => setTab('layers')}>
              <Badge size="sm" color="blue" className="max-w-[6.5rem] truncate pf-focus-badge">
                Layers
              </Badge>
            </button>
          )}
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {tab === 'foundation' && (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <FoundationSettings />
            </div>
          )}
          {tab === 'library' && <LibraryPanel />}
          {tab === 'layers' && <LayersPanel embedded />}
        </div>
      </div>

      <ShellAccordion title="Email" scrollable className="max-h-[min(38vh,20rem)] shrink-0">
        <EmailWorkflowPanel />
      </ShellAccordion>
    </ShellSidebar>
  )
}