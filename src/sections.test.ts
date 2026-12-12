import assert from 'node:assert/strict'
import { Box } from 'tldraw'
import { layoutFromContentBounds, SECTION_PAD, SECTION_TITLE_H } from './sections'

const bounds = new Box(100, 200, 300, 400)
const layout = layoutFromContentBounds(bounds)
assert.equal(layout.x, 100 - SECTION_PAD)
assert.equal(layout.y, 200 - SECTION_PAD - SECTION_TITLE_H)
assert.equal(layout.w, 300 + SECTION_PAD * 2)
assert.equal(layout.h, 400 + SECTION_PAD * 2)

console.log('sections.test.ts ok')