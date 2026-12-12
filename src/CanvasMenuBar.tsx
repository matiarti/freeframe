import { useCallback, useRef, useState, type SyntheticEvent } from 'react'
import {
  DefaultActionsMenu,
  DefaultMainMenu,
  DefaultQuickActions,
  DefaultZoomMenu,
  TldrawUiButtonIcon,
  TldrawUiToolbar,
  TldrawUiToolbarButton,
  useActions,
  useEditor,
  useValue,
  type TLPageId,
} from 'tldraw'
import { Dropdown, Input, Modal, Text } from '@fluxui-dev/react'
import { DocumentDuplicateIcon, PencilIcon, PlusIcon, TrashIcon } from '@fluxui-dev/react/icons'
import { useListDragReorder } from './listDragReorder'
import { reorderCanvasPage } from './pageActions'

function stopCanvas(e: SyntheticEvent) {
  e.stopPropagation()
}

export function SidebarActionBar() {
  const actions = useActions()

  return (
    <div
      className="pf-action-bar pf-actions-inline shrink-0 rounded-xl border border-zinc-800/80 bg-zinc-950 p-0.5"
      onPointerDown={stopCanvas}
      onWheel={stopCanvas}
    >
      <div className="flex min-w-0 items-stretch">
        <div className="flex shrink-0 items-center pr-0.5">
          <DefaultMainMenu />
        </div>
        <div className="w-px shrink-0 self-stretch bg-zinc-800" aria-hidden />
        <div className="pf-actions-edit min-w-0 flex-1 overflow-x-auto">
          <TldrawUiToolbar orientation="horizontal" label="Edit">
            <DefaultQuickActions />
            <DefaultActionsMenu />
          </TldrawUiToolbar>
        </div>
        <div className="w-px shrink-0 self-stretch bg-zinc-800" aria-hidden />
        <div className="pf-actions-zoom flex shrink-0 items-center pl-0.5">
          <TldrawUiToolbar orientation="horizontal" label="Zoom">
            <TldrawUiToolbarButton
              type="icon"
              title="Zoom out"
              onClick={() => actions['zoom-out'].onSelect('navigation-zone')}
            >
              <TldrawUiButtonIcon small icon="minus" />
            </TldrawUiToolbarButton>
            <DefaultZoomMenu />
            <TldrawUiToolbarButton
              type="icon"
              title="Zoom in"
              onClick={() => actions['zoom-in'].onSelect('navigation-zone')}
            >
              <TldrawUiButtonIcon small icon="plus" />
            </TldrawUiToolbarButton>
          </TldrawUiToolbar>
        </div>
      </div>
    </div>
  )
}

export function PageListPanel() {
  const editor = useEditor()
  const pages = useValue('pages', () => editor.getPages(), [editor])
  const currentId = useValue('currentPageId', () => editor.getCurrentPageId(), [editor])
  const readonly = useValue('readonly', () => editor.getIsReadonly(), [editor])
  const canAdd = !readonly && pages.length < editor.options.maxPages
  const listRef = useRef<HTMLUListElement>(null)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [draftName, setDraftName] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const onReorder = useCallback(
    (fromId: string, toId: string, where: 'before' | 'after') => {
      reorderCanvasPage(editor, fromId, toId, where)
    },
    [editor],
  )

  const { rowProps, dropMarker } = useListDragReorder({
    containerRef: listRef,
    enabled: !readonly && pages.length > 1,
    onDrop: onReorder,
  })

  function startRename(id: string, name: string) {
    if (readonly) return
    setRenamingId(id)
    setDraftName(name)
  }

  function commitRename() {
    if (!renamingId) return
    const page = pages.find((p) => p.id === renamingId)
    const next = draftName.trim()
    setRenamingId(null)
    if (!page || !next || next === page.name) return
    editor.renamePage(renamingId as TLPageId, next.slice(0, 80))
  }

  if (editor.options.maxPages <= 1 && pages.length <= 1) {
    return (
      <p className="truncate px-1 py-0.5 text-[11px] font-medium text-zinc-400">
        {pages[0]?.name || 'Page'}
      </p>
    )
  }

  const deletingPage = deletingId ? pages.find((p) => p.id === deletingId) : null

  return (
    <div className="flex flex-col gap-1" onPointerDown={stopCanvas} onWheel={stopCanvas}>
      <ul
        ref={listRef}
        className="max-h-40 space-y-0.5 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950 p-0.5"
        role="listbox"
        aria-label="Pages"
      >
        {pages.map((page) => {
          const active = page.id === currentId
          const renaming = renamingId === page.id
          return (
            <li
              key={page.id}
              className={`pf-reorder-row relative ${dropMarker(page.id)}`}
              {...rowProps(page.id, !readonly)}
            >
              {renaming ? (
                <Input
                  size="sm"
                  autoFocus
                  aria-label="Page name"
                  value={draftName}
                  maxLength={80}
                  className="w-full border-zinc-700! bg-zinc-900! text-[11px]!"
                  onChange={(e: { target: { value: string } }) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e: { key: string; preventDefault: () => void; stopPropagation: () => void }) => {
                    e.stopPropagation()
                    if (e.key === 'Enter') { e.preventDefault(); commitRename() }
                    if (e.key === 'Escape') { setRenamingId(null) }
                  }}
                />
              ) : (
                <div className="group flex min-w-0 items-center gap-0.5">
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => editor.setCurrentPage(page.id)}
                    onDoubleClick={() => startRename(page.id, page.name)}
                    className={[
                      'min-w-0 flex-1 truncate rounded px-2 py-1 text-left text-[11px] font-medium transition-colors',
                      active
                        ? 'bg-zinc-800 text-zinc-50 ring-1 ring-zinc-700'
                        : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200',
                    ].join(' ')}
                  >
                    {page.name}
                  </button>
                  {!readonly && (
                    <Dropdown>
                      <Dropdown.Trigger>
                        <button
                          type="button"
                          aria-label={`Page actions: ${page.name}`}
                          className="flex size-6 shrink-0 items-center justify-center rounded text-zinc-500 opacity-0 transition-opacity group-hover:opacity-100 hover:bg-zinc-800 hover:text-zinc-200"
                          onPointerDown={(e) => e.stopPropagation()}
                        >
                          •••
                        </button>
                      </Dropdown.Trigger>
                      <Dropdown.Menu>
                        <Dropdown.Item icon={PencilIcon} onClick={() => startRename(page.id, page.name)}>
                          Rename
                        </Dropdown.Item>
                        <Dropdown.Item
                          icon={DocumentDuplicateIcon}
                          disabled={!canAdd}
                          onClick={() => editor.duplicatePage(page.id)}
                        >
                          Duplicate
                        </Dropdown.Item>
                        <Dropdown.Item
                          icon={TrashIcon}
                          variant="danger"
                          disabled={pages.length <= 1}
                          onClick={() => setDeletingId(page.id)}
                        >
                          Delete
                        </Dropdown.Item>
                      </Dropdown.Menu>
                    </Dropdown>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {canAdd && (
        <button
          type="button"
          onClick={() => editor.createPage({ name: `Page ${pages.length + 1}` })}
          className="flex items-center justify-center gap-1 rounded-md border border-dashed border-zinc-700 px-2 py-0.5 text-[10px] font-medium text-zinc-500 transition-colors hover:border-zinc-600 hover:text-zinc-300"
        >
          <PlusIcon className="size-3" aria-hidden />
          New page
        </button>
      )}

      <Modal open={!!deletingPage} onOpenChange={(o) => { if (!o) setDeletingId(null) }}>
        <div className="flex flex-col gap-3">
          <Text className="text-sm font-semibold text-zinc-50">Delete “{deletingPage?.name}”?</Text>
          <Text variant="subtle" className="text-sm">
            All frames on this page are removed permanently.
          </Text>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="rounded-md px-3 py-1.5 text-sm text-zinc-400 hover:text-zinc-200"
              onClick={() => setDeletingId(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-500"
              onClick={() => {
                if (deletingId) editor.deletePage(deletingId as TLPageId)
                setDeletingId(null)
              }}
            >
              Delete
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}