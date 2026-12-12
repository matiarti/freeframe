import { useSyncExternalStore } from 'react'
import { useEditor, useValue } from 'tldraw'
import { getCollabPeers, getCollabPeersServerSnapshot, getCollabSelfId, subscribePeers } from './collab'

export function CollabCursors() {
  const editor = useEditor()
  const pageId = useValue('page', () => editor.getCurrentPageId(), [editor])
  const peers = useSyncExternalStore(subscribePeers, getCollabPeers, getCollabPeersServerSnapshot)
  const selfId = getCollabSelfId()

  return (
    <div className="pointer-events-none absolute inset-0 z-[360] overflow-hidden">
      {peers
        .filter((p) => p.id !== selfId && (!p.pageId || p.pageId === pageId))
        .map((p) => {
          const screen = editor.pageToScreen({ x: p.x, y: p.y })
          return (
            <div
              key={p.id}
              className="absolute -translate-x-0.5 -translate-y-0.5 transition-transform duration-75 will-change-transform"
              style={{ left: screen.x, top: screen.y }}
            >
              <svg width="18" height="22" viewBox="0 0 18 22" className="drop-shadow-sm">
                <path
                  d="M1 1 L1 16 L6 12 L9 19 L11 18 L8 11 L14 11 Z"
                  fill={p.color}
                  stroke="rgba(0,0,0,0.35)"
                  strokeWidth="0.75"
                />
              </svg>
              <span
                className="ml-2 mt-0.5 inline-block max-w-[140px] truncate rounded px-1.5 py-0.5 text-[11px] font-medium text-white shadow"
                style={{ background: p.color }}
              >
                {p.name}
              </span>
            </div>
          )
        })}
    </div>
  )
}