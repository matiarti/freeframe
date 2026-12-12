import { useEffect } from 'react'
import {
  EDGE_INSET,
  RIGHT_SIDEBAR_CLEARANCE,
  SHELL_CONTENT_TOP,
  SIDEBAR_CLEARANCE,
  SIDEBAR_COLLAPSED_W,
} from './layout'

export function ShellInsets({
  leftCollapsed,
  rightCollapsed,
}: {
  leftCollapsed: boolean
  rightCollapsed: boolean
}) {
  useEffect(() => {
    const root = document.documentElement
    const left = leftCollapsed ? EDGE_INSET + SIDEBAR_COLLAPSED_W + 8 : SIDEBAR_CLEARANCE
    const right = rightCollapsed ? EDGE_INSET + SIDEBAR_COLLAPSED_W + 8 : RIGHT_SIDEBAR_CLEARANCE
    root.style.setProperty('--pf-edge-inset', `${EDGE_INSET}px`)
    root.style.setProperty('--pf-shell-left', `${left}px`)
    root.style.setProperty('--pf-shell-right', `${right}px`)
    root.style.setProperty('--pf-shell-content-top', `${SHELL_CONTENT_TOP}px`)
    return () => {
      root.style.removeProperty('--pf-edge-inset')
      root.style.removeProperty('--pf-shell-left')
      root.style.removeProperty('--pf-shell-right')
      root.style.removeProperty('--pf-shell-content-top')
    }
  }, [leftCollapsed, rightCollapsed])
  return null
}