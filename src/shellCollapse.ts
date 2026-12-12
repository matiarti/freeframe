import { useCallback, useRef, useState } from 'react'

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
  const snap = useRef({ left: leftCollapsed, right: rightCollapsed })
  snap.current = { left: leftCollapsed, right: rightCollapsed }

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

  const expandLeft = useCallback(() => {
    setLeftCollapsed((c) => {
      if (!c) return c
      write(leftKey, false)
      return false
    })
  }, [])

  const toggleZen = useCallback(() => {
    const { left, right } = snap.current
    const collapseBoth = !(left && right)
    write(leftKey, collapseBoth)
    write(rightKey, collapseBoth)
    setLeftCollapsed(collapseBoth)
    setRightCollapsed(collapseBoth)
  }, [])

  return { leftCollapsed, rightCollapsed, toggleLeft, toggleRight, expandRight, expandLeft, toggleZen }
}