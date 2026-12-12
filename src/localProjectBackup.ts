import { getSnapshot, loadSnapshot, type Editor } from 'tldraw'

const DB_NAME = 'pf-project-backups'
const STORE = 'snapshots'
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

type Row = { projectId: string; savedAt: number; canvas: unknown }

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'projectId' })
    }
  })
}

export function shapeCountInSnapshot(snapshot: unknown): number {
  const store = (snapshot as { document?: { store?: Record<string, { typeName?: string }> } })?.document?.store
  if (!store) return 0
  return Object.values(store).filter((r) => r?.typeName === 'shape').length
}

let writeTimer: ReturnType<typeof setTimeout> | undefined
let pending: { projectId: string; editor: Editor } | null = null

/** Debounced browser backup — survives server wipes and bad saves. */
export function scheduleLocalProjectBackup(projectId: string, editor: Editor) {
  pending = { projectId, editor }
  clearTimeout(writeTimer)
  writeTimer = setTimeout(() => {
    const job = pending
    pending = null
    if (!job) return
    void writeLocalBackup(job.projectId, getSnapshot(job.editor.store))
  }, 2000)
}

export async function writeLocalBackup(projectId: string, canvas: unknown) {
  if (!projectId || typeof indexedDB === 'undefined') return
  try {
    const db = await openDb()
    const row: Row = { projectId, savedAt: Date.now(), canvas }
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
      tx.objectStore(STORE).put(row)
    })
    db.close()
  } catch (e) {
    console.warn('Local project backup failed', e)
  }
}

export async function readLocalBackup(projectId: string): Promise<Row | null> {
  if (!projectId || typeof indexedDB === 'undefined') return null
  try {
    const db = await openDb()
    const row = await new Promise<Row | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly')
      tx.onerror = () => reject(tx.error)
      const req = tx.objectStore(STORE).get(projectId)
      req.onsuccess = () => resolve(req.result as Row | undefined)
      req.onerror = () => reject(req.error)
    })
    db.close()
    if (!row || Date.now() - row.savedAt > MAX_AGE_MS) return null
    return row
  } catch {
    return null
  }
}

export async function restoreLocalBackup(editor: Editor, projectId: string): Promise<boolean> {
  const row = await readLocalBackup(projectId)
  if (!row?.canvas) return false
  loadSnapshot(editor.store, row.canvas as any)
  return true
}

export function flushLocalProjectBackup() {
  clearTimeout(writeTimer)
  if (!pending) return Promise.resolve()
  const job = pending
  pending = null
  return writeLocalBackup(job.projectId, getSnapshot(job.editor.store))
}