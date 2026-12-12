import { useEffect, type RefObject } from 'react'

/** Avoid React/DevTools warnings when a listener is passive (wheel/touch on the root). */
export function preventDefaultIfPossible(e: { cancelable?: boolean; preventDefault(): void }) {
  if (e.cancelable) e.preventDefault()
}

/** Keep sidebar / overlay scroll from reaching tldraw's passive wheel handler. */
export function useStopWheelPropagation(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const stop = (e: WheelEvent) => e.stopPropagation()
    el.addEventListener('wheel', stop, { capture: true, passive: true })
    return () => el.removeEventListener('wheel', stop, { capture: true })
  }, [ref])
}