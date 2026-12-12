import type { SyntheticEvent } from 'react'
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
} from 'tldraw'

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

  if (editor.options.maxPages <= 1 && pages.length <= 1) {
    return (
      <p className="truncate px-1 py-0.5 text-[11px] font-medium text-zinc-400">
        {pages[0]?.name || 'Page'}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-1" onPointerDown={stopCanvas} onWheel={stopCanvas}>
      <ul
        className="max-h-28 space-y-0.5 overflow-y-auto rounded-md border border-zinc-800 bg-zinc-950 p-0.5"
        role="listbox"
        aria-label="Pages"
      >
        {pages.map((page) => {
          const active = page.id === currentId
          return (
            <li key={page.id}>
              <button
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => editor.setCurrentPage(page.id)}
                className={[
                  'w-full truncate rounded px-2 py-1 text-left text-[11px] font-medium transition-colors',
                  active
                    ? 'bg-zinc-800 text-zinc-50 ring-1 ring-zinc-700'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200',
                ].join(' ')}
              >
                {page.name}
              </button>
            </li>
          )
        })}
      </ul>
      {canAdd && (
        <button
          type="button"
          onClick={() => editor.createPage({})}
          className="rounded-md border border-dashed border-zinc-700 px-2 py-0.5 text-[10px] font-medium text-zinc-500 transition-colors hover:border-zinc-600 hover:text-zinc-300"
        >
          + New page
        </button>
      )}
    </div>
  )
}