import { useEffect } from 'react'
import { useEditor } from 'tldraw'
import { createSectionFromSelection } from './sections'

function isTypingTarget(t: EventTarget | null) {
  const el = t as HTMLElement | null
  return !!(el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable))
}

export function CanvasShortcuts({ onToggleShell }: { onToggleShell: () => void }) {
  const editor = useEditor()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return
      const mod = e.metaKey || e.ctrlKey

      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        createSectionFromSelection(editor)
        return
      }

      if (mod && e.key === '\\') {
        e.preventDefault()
        onToggleShell()
        return
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editor, onToggleShell])

  return null
}