import { useSyncExternalStore } from 'react'

let pendingCompId: string | null = null
let rev = 0
const listeners = new Set<() => void>()
const emit = () => { rev++; listeners.forEach((l) => l()) }

/** Open Library → Components and expand the given master editor. */
export function openComponentMaster(compId: string) {
  pendingCompId = compId
  emit()
}

export function getPendingOpenComponent() {
  return pendingCompId
}

/** Called from Library panel after switching tab; clears the pending open request. */
export function acknowledgeOpenComponent(): string | null {
  const id = pendingCompId
  pendingCompId = null
  return id
}

export function useLibraryUiRev() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => rev)
}