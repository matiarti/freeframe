import { useEffect, useRef, useState } from 'react'
import { Badge, Button, Dropdown, Heading, Input, Modal, Text, Tooltip } from '@fluxui-dev/react'
import {
  ChevronRightIcon,
  PencilIcon,
  PlusIcon,
  RectangleStackIcon,
  TrashIcon,
  XMarkIcon,
} from '@fluxui-dev/react/icons'
import { useListDragReorder } from './listDragReorder'
import { reorderIds } from './projectOrder'

type ProjectRow = { id: string; name: string }

export function ProjectsFlyout(p: {
  projects: ProjectRow[]
  currentId: string
  switching?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  /** Opens the panel and starts renaming this project once mounted. */
  focusRenameId?: string | null
  onOpen: (id: string) => void
  onNew: () => void
  onRename: (id: string, name: string) => void
  onRequestDelete: (id: string) => void
  onReorder?: (ids: string[]) => void
  trigger?: 'rail' | 'chip'
}) {
  const [localOpen, setLocalOpen] = useState(false)
  const open = p.open ?? localOpen
  const setOpen = (v: boolean) => {
    p.onOpenChange?.(v)
    if (p.open === undefined) setLocalOpen(v)
  }

  const current = p.projects.find((x) => x.id === p.currentId)
  const projectIds = p.projects.map((x) => x.id)
  const listRef = useRef<HTMLUListElement>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')

  useEffect(() => {
    if (!open || !p.focusRenameId) return
    const proj = p.projects.find((x) => x.id === p.focusRenameId)
    if (!proj) return
    setRenamingId(p.focusRenameId)
    setDraftName(proj.name ?? '')
  }, [open, p.focusRenameId, p.projects])

  const listDrag = useListDragReorder({
    containerRef: listRef,
    enabled: !!p.onReorder && p.projects.length > 1,
    axis: 'y',
    onDrop: (fromId, toId, where) => {
      if (!p.onReorder) return
      p.onReorder(reorderIds(projectIds, fromId, toId, where))
    },
  })

  function commitRename(forId: string) {
    const proj = p.projects.find((x) => x.id === forId)
    setRenamingId(null)
    const next = draftName.trim()
    if (!next || next === proj?.name) {
      setDraftName(proj?.name ?? '')
      return
    }
    p.onRename(forId, next)
  }

  function pick(id: string) {
    if (p.switching || id === p.currentId) return
    setOpen(false)
    p.onOpen(id)
  }

  const trigger =
    p.trigger === 'chip' ? (
      <Tooltip content="All projects">
        <button
          type="button"
          data-testid="projects-flyout-trigger"
          onClick={() => setOpen(true)}
          className="flex max-w-full min-w-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 p-0.5"
        >
          <span className="max-w-[6.5rem] min-w-0 truncate rounded-md px-2 py-1 text-left text-[11px] font-medium pf-segment-active text-zinc-50 ring-1">
            {current?.name || 'Untitled'}
          </span>
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-900 hover:text-zinc-200">
            <RectangleStackIcon className="size-3.5" aria-hidden />
          </span>
        </button>
      </Tooltip>
    ) : (
      <Tooltip content="Projects">
        <button
          type="button"
          data-testid="projects-flyout-trigger"
          onClick={() => setOpen(true)}
          className="group flex h-7 max-w-[min(36vw,14rem)] min-w-0 items-center gap-1.5 rounded-lg border border-zinc-800/90 bg-zinc-900/50 pl-2 pr-1.5 text-left transition-colors hover:border-zinc-700 hover:bg-zinc-900"
        >
          <RectangleStackIcon className="size-3.5 shrink-0 text-zinc-500 group-hover:text-zinc-300" aria-hidden />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-100">
            {current?.name || 'Untitled'}
          </span>
          {p.projects.length > 1 ? (
            <Badge color="zinc" className="shrink-0 text-[10px]!">
              {p.projects.length}
            </Badge>
          ) : null}
          <ChevronRightIcon className="size-3 shrink-0 text-zinc-500" aria-hidden />
        </button>
      </Tooltip>
    )

  return (
    <>
      {trigger}

      <Modal
        open={open}
        onOpenChange={setOpen}
        flyout
        position="right"
        variant="default"
        className="flex w-[min(100vw,22rem)]! flex-col gap-0! p-0!"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-6 pt-8">
          <div className="flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <Heading size="lg">Projects</Heading>
              <Text variant="subtle" className="text-sm">
                {p.projects.length === 1 ? '1 project' : `${p.projects.length} projects`}
              </Text>
            </div>
            <Button
              size="sm"
              variant="primary"
              icon={PlusIcon}
              onClick={() => {
                p.onNew()
              }}
            >
              New
            </Button>
          </div>

          <ul
            ref={listRef}
            className="min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950/80 p-1"
            role="listbox"
            aria-label="Projects"
          >
            {p.projects.map((proj) => {
              const active = proj.id === p.currentId
              const renaming = renamingId === proj.id
              return (
                <li
                  key={proj.id}
                  className={`pf-reorder-row relative ${listDrag.dropMarker(proj.id)}`}
                  {...listDrag.rowProps(proj.id, !!p.onReorder && !renaming)}
                >
                  {renaming ? (
                    <Input
                      size="sm"
                      autoFocus
                      aria-label="Project name"
                      value={draftName}
                      maxLength={80}
                      placeholder="Untitled"
                      className="w-full border-zinc-700! bg-zinc-900! text-xs!"
                      onChange={(e: { target: { value: string } }) => setDraftName(e.target.value)}
                      onBlur={() => commitRename(proj.id)}
                      onKeyDown={(e: {
                        key: string
                        preventDefault: () => void
                        stopPropagation: () => void
                      }) => {
                        e.stopPropagation()
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          commitRename(proj.id)
                        }
                        if (e.key === 'Escape') {
                          setRenamingId(null)
                          setDraftName(proj.name ?? '')
                        }
                      }}
                    />
                  ) : (
                    <div className="group flex min-w-0 items-center gap-0.5">
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        data-testid={active ? 'project-tab-active' : undefined}
                        disabled={p.switching && !active}
                        onClick={() => pick(proj.id)}
                        onDoubleClick={() => {
                          setRenamingId(proj.id)
                          setDraftName(proj.name ?? '')
                        }}
                        className={[
                          'flex min-w-0 flex-1 items-center gap-2 truncate rounded-md px-2.5 py-2 text-left text-xs font-medium transition-colors',
                          active
                            ? 'bg-zinc-800 text-zinc-50 ring-1 ring-zinc-700'
                            : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200',
                          p.switching && !active ? 'opacity-50' : '',
                        ].join(' ')}
                      >
                        {active ? (
                          <span
                            className="size-1.5 shrink-0 rounded-full"
                            style={{ background: 'var(--pf-accent)' }}
                            aria-hidden
                          />
                        ) : (
                          <span className="size-1.5 shrink-0" aria-hidden />
                        )}
                        <span className="min-w-0 truncate">{proj.name || 'Untitled'}</span>
                      </button>
                      <Dropdown>
                        <Dropdown.Trigger>
                          <button
                            type="button"
                            aria-label={`Actions for ${proj.name || 'Untitled'}`}
                            className="flex size-7 shrink-0 items-center justify-center rounded-md text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-zinc-800 hover:text-zinc-200"
                            onPointerDown={(e) => e.stopPropagation()}
                          >
                            <span className="text-sm leading-none">⋯</span>
                          </button>
                        </Dropdown.Trigger>
                        <Dropdown.Menu>
                          <Dropdown.Item
                            onClick={() => {
                              setRenamingId(proj.id)
                              setDraftName(proj.name ?? '')
                            }}
                          >
                            <PencilIcon className="size-3.5" aria-hidden />
                            Rename
                          </Dropdown.Item>
                          <Dropdown.Item
                            variant="danger"
                            onClick={() => {
                              setOpen(false)
                              p.onRequestDelete(proj.id)
                            }}
                          >
                            <TrashIcon className="size-3.5" aria-hidden />
                            Delete…
                          </Dropdown.Item>
                        </Dropdown.Menu>
                      </Dropdown>
                      {!p.switching && (
                        <Tooltip content="Delete project">
                          <button
                            type="button"
                            aria-label={`Delete ${proj.name || 'Untitled'}`}
                            className="mr-0.5 flex size-6 shrink-0 items-center justify-center rounded-md text-zinc-600 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-zinc-800 hover:text-red-400 md:hidden"
                            onClick={(e) => {
                              e.stopPropagation()
                              setOpen(false)
                              p.onRequestDelete(proj.id)
                            }}
                          >
                            <XMarkIcon className="size-3" aria-hidden />
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          <Text variant="subtle" className="shrink-0 text-[11px] leading-snug">
            Double-click a name to rename. Drag rows to reorder.
          </Text>
        </div>
      </Modal>
    </>
  )
}