import { useCallback, useState } from 'react'

const leftKey = 'pf:shell:left'
const rightKey = 'pf:shell:right'

function read(key: string, fallback: boolean) {
  try {
    const v = localStorage.getItem(key)
    if (v === '1') return true
    if (v === '0') return false
  } catch { /* private mode */ }
  return fallback
}

function write(key: string, collapsed: boolean) {
  try { localStorage.setItem(key, collapsed ? '1' : '0') } catch { /* ignore */ }
}

export function useShellCollapse() {
  const [leftCollapsed, setLeftCollapsed] = useState(() => read(leftKey, false))
  const [rightCollapsed, setRightCollapsed] = useState(() => read(rightKey, false))

  const toggleLeft = useCallback(() => {
    setLeftCollapsed((c) => {
      write(leftKey, !c)
      return !c
    })
  }, [])

  const toggleRight = useCallback(() => {
    setRightCollapsed((c) => {
      write(rightKey, !c)
      return !c
    })
  }, [])

  const expandRight = useCallback(() => {
    setRightCollapsed((c) => {
      if (!c) return c
      write(rightKey, false)
      return false
    })
  }, [])

  return { leftCollapsed, rightCollapsed, toggleLeft, toggleRight, expandRight }
}