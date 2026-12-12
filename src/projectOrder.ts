export type ProjectRef = { id: string }

const key = (userId: string) => `pf:project-order:${userId}`

export function readProjectOrder(userId: string): string[] {
  try {
    const raw = localStorage.getItem(key(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function writeProjectOrder(userId: string, ids: string[]) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(ids))
  } catch { /* private mode */ }
}

/** Merge server list with a saved tab order; unknown projects append in server order. */
export function sortProjectsByOrder<T extends ProjectRef>(projects: T[], order: string[]): T[] {
  if (!order.length) return projects
  const map = new Map(projects.map((p) => [p.id, p]))
  const out: T[] = []
  const seen = new Set<string>()
  for (const id of order) {
    const p = map.get(id)
    if (p) {
      out.push(p)
      seen.add(id)
    }
  }
  for (const p of projects) {
    if (!seen.has(p.id)) out.push(p)
  }
  return out
}

export function reorderIds(ids: string[], fromId: string, toId: string, where: 'before' | 'after'): string[] {
  if (fromId === toId) return ids
  const next = ids.filter((id) => id !== fromId)
  let at = next.indexOf(toId)
  if (at < 0) return ids
  if (where === 'after') at += 1
  next.splice(at, 0, fromId)
  return next
}