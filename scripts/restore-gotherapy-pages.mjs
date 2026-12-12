#!/usr/bin/env node
/**
 * One-off recovery: GoTherapy lost multi-page layout after tldraw 3.12 downgrade.
 * Splits frames on page:page into Mails (captured raw) vs Tests (generated raw=false).
 */
import { DatabaseSync } from 'node:sqlite'
import { gzipSync, gunzipSync } from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'

const DB = path.resolve('data/app.db')
const PROJECT_NAME = 'GoTherapy'
const MAILS_PAGE_ID = 'page:page'
const TESTS_PAGE_ID = 'page:Jh2B8ldFc2jtPo-Lh5KuS'

function cameraForBounds(minX, minY, maxX, maxY) {
  const w = Math.max(1, maxX - minX)
  const h = Math.max(1, maxY - minY)
  const midX = (minX + maxX) / 2
  const midY = (minY + maxY) / 2
  const z = Math.min(0.35, 900 / w, 700 / h)
  return { x: 700 / z - midX, y: 400 / z - midY, z }
}

function boundsForShapes(shapes) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const s of shapes) {
    const w = s.props?.w ?? 100
    const h = s.props?.h ?? 100
    minX = Math.min(minX, s.x)
    minY = Math.min(minY, s.y)
    maxX = Math.max(maxX, s.x + w)
    maxY = Math.max(maxY, s.y + h)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 1100, maxY: 800 }
  return { minX, minY, maxX, maxY }
}

const db = new DatabaseSync(DB)
const row = db.prepare('SELECT id, name, canvas, rev FROM projects WHERE name = ?').get(PROJECT_NAME)
if (!row?.canvas) {
  console.error(`No project "${PROJECT_NAME}" with canvas in ${DB}`)
  process.exit(1)
}

const backup = path.join(path.dirname(DB), `GoTherapy-pre-page-restore-rev${row.rev}.canvas.json.gz`)
fs.writeFileSync(backup, row.canvas)
console.log('Backup written:', backup)

const snap = JSON.parse(gunzipSync(row.canvas).toString('utf8'))
const store = snap.document.store

const pages = Object.values(store).filter((r) => r?.typeName === 'page')
if (pages.length < 2) {
  store[TESTS_PAGE_ID] = {
    id: TESTS_PAGE_ID,
    typeName: 'page',
    name: 'Tests',
    index: 'a2',
    meta: {},
  }
}

const pageMails = store[MAILS_PAGE_ID]
const pageTests = store[TESTS_PAGE_ID]
if (!pageMails || !pageTests) {
  console.error('Missing page records')
  process.exit(1)
}
pageMails.name = 'Mails'
pageMails.index = 'a1'
pageTests.name = 'Tests'
pageTests.index = 'a2'

const shapes = Object.values(store).filter((r) => r?.typeName === 'shape')
const mailsShapes = []
const testsShapes = []

for (const s of shapes) {
  if (s.type === 'html-frame') {
    if (s.props?.raw) {
      s.parentId = MAILS_PAGE_ID
      mailsShapes.push(s)
    } else {
      s.parentId = TESTS_PAGE_ID
      testsShapes.push(s)
    }
  } else if (s.type === 'text') {
    s.parentId = TESTS_PAGE_ID
    testsShapes.push(s)
  }
}

if (testsShapes.length) {
  const minY = Math.min(...testsShapes.map((s) => s.y))
  for (const s of testsShapes) s.y -= minY
}

const mailsB = boundsForShapes(mailsShapes)
const testsB = boundsForShapes(testsShapes)

snap.session = snap.session || {}
snap.session.currentPageId = MAILS_PAGE_ID
snap.session.pageStates = [
  {
    pageId: MAILS_PAGE_ID,
    camera: cameraForBounds(mailsB.minX, mailsB.minY, mailsB.maxX, mailsB.maxY),
    selectedShapeIds: [],
    focusedGroupId: null,
  },
  {
    pageId: TESTS_PAGE_ID,
    camera: cameraForBounds(testsB.minX, testsB.minY, testsB.maxX, testsB.maxY),
    selectedShapeIds: [],
    focusedGroupId: null,
  },
]

const blob = gzipSync(Buffer.from(JSON.stringify(snap)))
db.prepare('UPDATE projects SET canvas = ?, rev = rev + 1, updated_at = ? WHERE id = ?').run(blob, Date.now(), row.id)

console.log(`Restored pages for "${PROJECT_NAME}":`)
console.log(`  Mails (${MAILS_PAGE_ID}): ${mailsShapes.length} shapes`)
console.log(`  Tests (${TESTS_PAGE_ID}): ${testsShapes.length} shapes`)
console.log('Reload the project in the app (refresh).')