import assert from 'node:assert/strict'
import { shapeCountInSnapshot } from './localProjectBackup'

const snap = {
  document: {
    store: {
      'shape:1': { typeName: 'shape', type: 'html-frame' },
      'page:page': { typeName: 'page' },
    },
  },
}
assert.equal(shapeCountInSnapshot(snap), 1)
assert.equal(shapeCountInSnapshot(null), 0)

console.log('localProjectBackup.test.ts ok')