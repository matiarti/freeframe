import type { ReactNode } from 'react'
import { EDGE_INSET, TOP_RAIL_H } from './layout'

export function ShellTopRail({ children }: { children: ReactNode }) {
  return (
    <header
      data-testid="shell-top-rail"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pf-top-tabbar absolute inset-x-0 top-0 z-[370] flex select-none items-end bg-zinc-950 text-zinc-100"
      style={{
        height: TOP_RAIL_H,
        paddingLeft: EDGE_INSET,
        paddingRight: EDGE_INSET,
      }}
    >
      {children}
    </header>
  )
}