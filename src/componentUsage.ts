import type { Editor } from 'tldraw'
import { htmlFrames } from './canvas.ts'

export type ComponentUsage = { id: string; slots: number; frames: string[] }

export function componentUsageOnCanvas(editor: Editor): Map<string, ComponentUsage> {
  const map = new Map<string, ComponentUsage>()
  for (const shape of htmlFrames(editor)) {
    const re = /data-pf-comp="(c\d+)"/g
    let m: RegExpExecArray | null
    while ((m = re.exec(shape.props.html))) {
      const id = m[1]
      const row = map.get(id) || { id, slots: 0, frames: [] }
      row.slots++
      if (!row.frames.includes(shape.props.fid)) row.frames.push(shape.props.fid)
      map.set(id, row)
    }
  }
  return map
}

export function orphanedComponentIds(editor: Editor, componentIds: string[]): string[] {
  const usage = componentUsageOnCanvas(editor)
  return componentIds.filter((id) => !usage.has(id))
}