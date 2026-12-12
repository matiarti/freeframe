import { useEffect } from 'react'
import { tokenStore } from './tokens'

/** Mirror Foundation primary onto the app shell for tabs, rings, and badges. */
export function ShellChromeVars() {
  useEffect(() => {
    const root = document.querySelector('.pf-workspace') as HTMLElement | null
    if (!root) return

    const apply = () => {
      const t = tokenStore.get()
      root.style.setProperty('--pf-accent', t.colorPrimary)
      root.style.setProperty('--pf-accent-text', t.colorPrimaryText)
      root.style.setProperty('--pf-accent-muted', `${t.colorPrimary}40`)
    }
    apply()
    const unsub = tokenStore.subscribe(apply)
    return () => { unsub() }
  }, [])

  return null
}