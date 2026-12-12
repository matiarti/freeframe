import { useState, type ReactNode } from 'react'
import { Card, Tooltip } from '@fluxui-dev/react'
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from '@fluxui-dev/react/icons'
import { ShellCard } from './shellCard'
import { EDGE_INSET, SIDEBAR_COLLAPSED_W, SIDEBAR_W, RIGHT_SIDEBAR_W } from './layout'

export function ShellAccordion({
  title,
  children,
  defaultOpen = false,
  className = '',
  bodyClassName = '',
  scrollable = false,
}: {
  title: string
  children: ReactNode
  defaultOpen?: boolean
  className?: string
  bodyClassName?: string
  /** Body scrolls when content exceeds the accordion height (requires a max height on `className`). */
  scrollable?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const fill = `${className} ${bodyClassName}`.includes('flex-1')
  const scrollBody =
    scrollable ||
    /\boverflow-(y-auto|auto)\b/.test(bodyClassName)

  return (
    <section
      className={[
        'overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/40',
        open && fill ? 'flex min-h-0 flex-1 flex-col' : open && scrollBody ? 'flex min-h-0 shrink-0 flex-col' : 'shrink-0',
        className,
      ].join(' ').trim()}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full shrink-0 items-center justify-between gap-1.5 px-2.5 py-1.5 text-left transition-colors hover:bg-zinc-900/60"
      >
        <span className="text-xs font-semibold text-zinc-100">{title}</span>
        <ChevronDownIcon
          className={`size-3.5 shrink-0 text-zinc-500 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden
        />
      </button>
      {open && (
        <div
          className={[
            'min-h-0 border-t border-zinc-800 px-2 py-1.5',
            scrollBody ? 'flex-1 overflow-y-auto' : '',
            bodyClassName,
          ]
            .join(' ')
            .trim()}
        >
          {children}
        </div>
      )}
    </section>
  )
}

/** @deprecated Use ShellAccordion */
export function ShellSection({
  title,
  description,
  children,
  className = '',
}: {
  title: string
  description?: string
  children: ReactNode
  className?: string
}) {
  return (
    <ShellAccordion title={title} defaultOpen className={className} bodyClassName={className}>
      {description && <p className="mb-1 text-[11px] text-zinc-500">{description}</p>}
      {children}
    </ShellAccordion>
  )
}

export function ShellSidebar({
  side,
  collapsed,
  onToggleCollapsed,
  title,
  description,
  testId,
  children,
}: {
  side: 'left' | 'right'
  collapsed: boolean
  onToggleCollapsed: () => void
  title: string
  description?: string
  testId: string
  children: ReactNode
}) {
  const w = collapsed ? SIDEBAR_COLLAPSED_W : side === 'left' ? SIDEBAR_W : RIGHT_SIDEBAR_W
  const pos = side === 'left' ? { left: EDGE_INSET } : { right: EDGE_INSET }
  const CollapseIcon = side === 'left'
    ? (collapsed ? ChevronRightIcon : ChevronLeftIcon)
    : (collapsed ? ChevronLeftIcon : ChevronRightIcon)

  return (
    <ShellCard
      data-testid={testId}
      variant="filled"
      body="flush"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className={`pf-shell-sidebar absolute z-[360] flex flex-col ${collapsed ? 'h-fit' : 'min-h-0'} ${side === 'left' ? 'pf-shell-left' : 'pf-shell-right'}`}
      style={{ ...pos, top: EDGE_INSET, width: w, ...(collapsed ? {} : { bottom: EDGE_INSET }) }}
    >
      <Card.Header
        size="sm"
        className={`shrink-0 px-2.5 py-2 ${collapsed ? 'flex justify-center border-b-0!' : 'border-b border-zinc-800!'}`}
      >
        <div className={`flex items-start gap-2 ${collapsed ? 'justify-center' : 'w-full'}`}>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <Card.Heading className="text-xs font-semibold tracking-tight text-zinc-50!">{title}</Card.Heading>
              {description && (
                <p className="mt-0.5 text-[11px] text-zinc-500">{description}</p>
              )}
            </div>
          )}
          <Tooltip content={collapsed ? 'Expand panel' : 'Collapse panel'}>
            <button
              type="button"
              aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
              onClick={onToggleCollapsed}
              className={`flex size-7 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 ${collapsed ? '' : 'ml-auto'}`}
            >
              <CollapseIcon className="size-3.5" aria-hidden />
            </button>
          </Tooltip>
        </div>
      </Card.Header>
      {!collapsed && (
        <Card.Body className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden px-2 py-2">
          {children}
        </Card.Body>
      )}
    </ShellCard>
  )
}