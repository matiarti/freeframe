import { useEffect } from 'react'
import { ShellAccordion, ShellSidebar } from './shellChrome'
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
    >
      <ComponentDetailsSection />
      {!instanceActive && (
        <ShellAccordion title="Import">
          <ImportActions />
        </ShellAccordion>
      )}
      <ShellAccordion title="Chat" defaultOpen bodyClassName="flex min-h-0 flex-1 flex-col">
        <ChatPanel projectId={projectId} embedded bare />
      </ShellAccordion>
    </ShellSidebar>
  )
}