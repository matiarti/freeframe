import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Badge, Tooltip } from '@fluxui-dev/react'
import { CubeIcon, RectangleStackIcon, SwatchIcon } from '@fluxui-dev/react/icons'
import { APP_NAME } from './appMeta'
import { FoundationSettings } from './FoundationPanel'
import { LibraryPanel } from './LibraryPanel'
import { LayersPanel } from './LayersPanel'
import { useInspect } from './inspect'
import { getPendingOpenComponent, useLibraryUiRev } from './libraryUi'
import { ShellAccordion, ShellSidebar } from './shellChrome'
import { PageListPanel, SidebarActionBar } from './CanvasMenuBar'
import { CanvasToolsPanel } from './CanvasTools'
import { EmailWorkflowPanel } from './EmailWorkflowPanel.tsx'

type Tab = 'foundation' | 'library' | 'layers'

const tabs: { id: Tab; label: string; icon: typeof SwatchIcon }[] = [
  { id: 'foundation', label: 'Foundation', icon: SwatchIcon },
  { id: 'library', label: 'Library', icon: CubeIcon },
  { id: 'layers', label: 'Layers', icon: RectangleStackIcon },
]

function SegmentTab({
  active,
  label,
  icon: Icon,
  onClick,
}: {
  active: boolean
  label: string
  icon: typeof SwatchIcon
  onClick: () => void
}) {
  return (
    <Tooltip content={label}>
      <button
        type="button"
        role="tab"
        aria-selected={active}
        aria-label={label}
        onClick={onClick}
        className={[
          'flex min-w-0 flex-1 items-center justify-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium transition-colors',
          active ? 'bg-zinc-800 text-zinc-50 ring-1 ring-zinc-700' : 'text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200',
        ].join(' ')}
      >
        <Icon className="size-3 shrink-0" aria-hidden />
        <span className="truncate text-[10px] leading-none">{label}</span>
      </button>
    </Tooltip>
  )
}

export function LeftShell({
  collapsed,
  onToggleCollapsed,
  projectBar,
}: {
  collapsed: boolean
  onToggleCollapsed: () => void
  projectBar?: ReactNode
}) {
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

  return (
    <ShellSidebar
      side="left"
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
      title={APP_NAME}
      testId="design-sidebar"
    >
      <SidebarActionBar />

      {projectBar && (
        <ShellAccordion title="Project" defaultOpen>
          {projectBar}
        </ShellAccordion>
      )}

      <ShellAccordion title="Page">
        <PageListPanel />
      </ShellAccordion>

      <ShellAccordion title="Design" defaultOpen bodyClassName="flex min-h-0 flex-1 flex-col">
        <div className="mb-1 flex items-center justify-end gap-1">
          {frame && tab !== 'layers' && (
            <button type="button" className="shrink-0" onClick={() => setTab('layers')}>
              <Badge size="sm" color="blue" className="max-w-[9rem] truncate">
                Frame · Layers
              </Badge>
            </button>
          )}
        </div>
        <div
          role="tablist"
          aria-label="Design panels"
          className="mb-1.5 flex gap-0.5 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
        >
          {tabs.map(({ id, label, icon }) => (
            <SegmentTab key={id} active={tab === id} label={label} icon={icon} onClick={() => setTab(id)} />
          ))}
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
      </ShellAccordion>

      <ShellAccordion title="Email">
        <EmailWorkflowPanel />
      </ShellAccordion>

      <ShellAccordion title="Tools">
        <CanvasToolsPanel />
      </ShellAccordion>
    </ShellSidebar>
  )
}