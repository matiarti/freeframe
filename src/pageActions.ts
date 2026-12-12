import { getIndexBetween, type IndexKey } from '@tldraw/utils'
import type { Editor, TLPageId } from 'tldraw'
import { reorderIds } from './projectOrder'

export function reorderCanvasPage(
  editor: Editor,
  fromId: string,
  toId: string,
  where: 'before' | 'after',
) {
  if (editor.getIsReadonly()) return
  const pages = editor.getPages()
  const ids = pages.map((p) => p.id)
  const nextIds = reorderIds(ids, fromId, toId, where)
  if (nextIds.join(',') === ids.join(',')) return
  const at = nextIds.indexOf(fromId as TLPageId)
  const before = at > 0 ? editor.getPage(nextIds[at - 1] as TLPageId) : null
  const after = at < nextIds.length - 1 ? editor.getPage(nextIds[at + 1] as TLPageId) : null
  const index = getIndexBetween(before?.index as IndexKey | undefined, after?.index as IndexKey | undefined)
  editor.updatePage({ id: fromId as TLPageId, index })
}