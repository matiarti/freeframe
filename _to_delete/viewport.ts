import { Box, Editor } from 'tldraw'

/**
 * Zoom to `bounds`, but keep the result clear of the floating UI (Foundation panel on the left, prompt bar at the bottom).
 * The chrome is sized in screen pixels, so measure the zoom first, then pad the bounds by the equivalent page distance.
 */
export function focusBounds(editor: Editor, bounds: Box, animate = true) {
  const LEFT = 300, BOTTOM = 290, TOP = 70
  editor.zoomToBounds(bounds, { inset: 40, animation: { duration: 0 } })
  const z = editor.getZoomLevel()
  const padded = new Box(bounds.x - LEFT / z, bounds.y - TOP / z, bounds.w + LEFT / z, bounds.h + (BOTTOM + TOP) / z)
  editor.zoomToBounds(padded, { inset: 40, animation: animate ? { duration: 300 } : { duration: 0 } })
}
