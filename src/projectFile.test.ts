import assert from 'node:assert'
import { unzipSync } from 'fflate'
import { inventoryCanvas } from './fpInventory.ts'
import { buildProjectFileBytes, FP_FORMAT, FP_VERSION, parseProjectFileBytes } from './projectFile.ts'
import { buildWorkspaceFileBytes, WORKSPACE_KIND } from './workspaceFile.ts'
import { defaultTokens } from './tokens.ts'

const foundation = {
  appearance: 'light' as const,
  palettes: { light: defaultTokens, dark: defaultTokens },
  fontHeading: defaultTokens.fontHeading,
  fontBody: defaultTokens.fontBody,
  radius: defaultTokens.radius,
  space: defaultTokens.space,
  baseSize: defaultTokens.baseSize,
}

const meta = {
  foundation,
  brand: null,
  assets: [{ id: 'abc', kind: 'img' as const, uri: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', w: 1, h: 1, name: 'x' }],
  components: [{ id: 'c1', name: 'Button', html: '<div data-pf-root></div>' }],
  emailTemplates: [{ id: 'et1', name: 'Shell', html: '<div></div>', w: 600, h: 900 }],
  email: {},
}

const canvas = {
  document: {
    store: {
      'page:a': { id: 'page:a', typeName: 'page', name: 'Mails', index: 'a1', meta: {} },
      'page:b': { id: 'page:b', typeName: 'page', name: 'Tests', index: 'a2', meta: {} },
      'shape:f1': {
        id: 'shape:f1',
        typeName: 'shape',
        type: 'html-frame',
        parentId: 'page:a',
        x: 0,
        y: 0,
        props: { fid: 'f1', title: 'Hero', html: '<div>hi</div>', w: 520, h: 380, raw: false },
      },
      'shape:f2': {
        id: 'shape:f2',
        typeName: 'shape',
        type: 'html-frame',
        parentId: 'page:b',
        x: 0,
        y: 0,
        props: { fid: 'f2', title: 'Pricing', html: '<div>$</div>', w: 520, h: 380, raw: true },
      },
      'shape:s1': {
        id: 'shape:s1',
        typeName: 'shape',
        type: 'pf-section',
        parentId: 'page:a',
        x: 0,
        y: 500,
        props: { sid: 's1', title: 'Group', memberIds: [] },
      },
    },
  },
}

const inv = inventoryCanvas(canvas)
assert.equal(inv.pages, 2)
assert.equal(inv.frames, 2)
assert.equal(inv.sections, 1)

const bytes = buildProjectFileBytes('Demo', canvas, meta as any)
const bundle = parseProjectFileBytes(bytes)

assert.equal(bundle.manifest.format, FP_FORMAT)
assert.equal(bundle.manifest.version, FP_VERSION)
assert.equal(bundle.manifest.name, 'Demo')
assert.equal(bundle.manifest.inventory?.pages, 2)
assert.equal(bundle.manifest.inventory?.frames, 2)
assert.equal(bundle.manifest.inventory?.components, 1)
assert.equal(bundle.manifest.inventory?.emailTemplates, 1)
assert.equal(bundle.manifest.inventory?.foundation, true)
assert.equal(bundle.meta.components[0].id, 'c1')
assert.deepEqual(bundle.canvas, canvas)

const json = JSON.stringify({ manifest: bundle.manifest, meta: bundle.meta, canvas: bundle.canvas })
assert.throws(() => parseProjectFileBytes(new TextEncoder().encode('{}')), /Not a funnypapers/)
assert.equal(parseProjectFileBytes(new TextEncoder().encode(json)).manifest.name, 'Demo')

const wsBytes = buildWorkspaceFileBytes('Team', ['p1', 'p2'], [
  { id: 'p1', name: 'Alpha', canvas, meta: meta as any },
  { id: 'p2', name: 'Beta', canvas: { document: { store: {} } }, meta: { ...meta, components: [] } as any },
])
assert.equal(wsBytes[0], 0x50)
assert.equal(wsBytes[1], 0x4b)
const wsEntries = unzipSync(wsBytes)
const wsManifest = JSON.parse(new TextDecoder().decode(wsEntries['manifest.json']))
assert.ok(wsEntries['foundation.json'])
assert.ok(wsEntries['projects/p1/canvas.json'])
assert.ok(wsEntries['projects/p2/meta.json'])
assert.equal(wsManifest.kind, WORKSPACE_KIND)
assert.equal(wsManifest.projectCount, 2)
assert.equal(wsManifest.inventory.projects, 2)
assert.equal(wsManifest.inventory.pages, 2)

console.log('projectFile tests passed')