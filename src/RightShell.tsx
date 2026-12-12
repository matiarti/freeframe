import { useEffect } from 'react'
import { ChatBubbleLeftRightIcon, ArrowUpTrayIcon } from '@fluxui-dev/react/icons'
import { ShellAccordion, ShellCollapsedIcon, ShellSidebar } from './shellChrome'
import { ImportActions } from './ImportDialog'
import { ChatPanel } from './ChatPanel'
import { ComponentInstancePanel, useComponentInstanceActive } from './ComponentInstancePanel'

function ComponentDetailsSection() {
  const active = useComponentInstanceActive()
  if (!active) return null
  return (
    <ShellAccordion
      key="component-details"
      title="Component"
      defaultOpen
      scrollable
      className="max-h-[min(52vh,28rem)] shrink-0"
    >
      <ComponentInstancePanel />
    </ShellAccordion>
  )
}

export function RightShell({
  collapsed,
  onToggleCollapsed,
  projectId,
  onExpand,
}: {
  collapsed: boolean
  onToggleCollapsed: () => void
  projectId: string
  onExpand?: () => void
}) {
  const instanceActive = useComponentInstanceActive()

  useEffect(() => {
    if (instanceActive) onExpand?.()
  }, [instanceActive, onExpand])

  return (
    <ShellSidebar
      side="right"
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
      title="Assistant"
      testId="right-shell"
      collapsedStrip={
        <>
          <ShellCollapsedIcon label="Chat" icon={ChatBubbleLeftRightIcon} onClick={onToggleCollapsed} />
          {!instanceActive && (
            <ShellCollapsedIcon label="Import" icon={ArrowUpTrayIcon} onClick={onToggleCollapsed} />
          )}
        </>
      }
    >
      <ComponentDetailsSection />
      {!instanceActive && (
        <ShellAccordion title="Import">
          <ImportActions />
        </ShellAccordion>
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ChatPanel projectId={projectId} embedded bare />
      </div>
    </ShellSidebar>
  )
}