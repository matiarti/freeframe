#!/usr/bin/env node
/**
 * Replace a project's canvas blob from a .canvas.json.gz backup (gzip of getSnapshot JSON).
 * Usage: node scripts/restore-canvas-from-backup.mjs GoTherapy path/to/backup.canvas.json.gz
 */
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

const [projectName, backupPath] = process.argv.slice(2)
if (!projectName || !backupPath) {
  console.error('Usage: node scripts/restore-canvas-from-backup.mjs <ProjectName> <backup.canvas.json.gz>')
  process.exit(1)
}
const dbPath = path.resolve('data/app.db')
const abs = path.resolve(backupPath)
if (!fs.existsSync(abs)) {
  console.error('Backup not found:', abs)
  process.exit(1)
}
const blob = fs.readFileSync(abs)
const db = new DatabaseSync(dbPath)
const row = db.prepare('SELECT id, canvas FROM projects WHERE name = ?').get(projectName)
if (!row) {
  console.error('No project named', projectName)
  process.exit(1)
}
const safety = path.join(
  path.dirname(dbPath),
  `${projectName}-before-restore-${Date.now()}.canvas.json.gz`,
)
fs.writeFileSync(safety, row.canvas)

db.prepare('UPDATE projects SET canvas = ?, rev = rev + 1, updated_at = ? WHERE id = ?').run(
  blob,
  Date.now(),
  row.id,
)
console.log('Restored canvas for', projectName, 'from', abs)
console.log('Previous canvas saved to', safety)
console.log('Hard-refresh the app and reopen the project.')