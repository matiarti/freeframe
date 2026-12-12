import assert from 'node:assert'
import { buildProjectFileBytes, FP_FORMAT, FP_VERSION, parseProjectFileBytes } from './projectFile.ts'
import { defaultTokens } from './tokens.ts'

const meta = {
  foundation: {
    appearance: 'light' as const,
    palettes: { light: defaultTokens, dark: defaultTokens },
    fontHeading: defaultTokens.fontHeading,
    fontBody: defaultTokens.fontBody,
    radius: defaultTokens.radius,
    space: defaultTokens.space,
    baseSize: defaultTokens.baseSize,
  },
  brand: null,
  assets: [],
  components: [{ id: 'c1', name: 'Button', html: '<div data-pf-root></div>' }],
  emailTemplates: [{ id: 'et1', name: 'Shell', html: '<div></div>', w: 600, h: 900 }],
  email: {},
}

const canvas = { store: { version: 1, shapes: {} } }

const bytes = buildProjectFileBytes('Demo', canvas, meta as any)
const bundle = parseProjectFileBytes(bytes)

assert.equal(bundle.manifest.format, FP_FORMAT)
assert.equal(bundle.manifest.version, FP_VERSION)
assert.equal(bundle.manifest.name, 'Demo')
assert.equal(bundle.meta.components[0].id, 'c1')
assert.deepEqual(bundle.canvas, canvas)

const json = JSON.stringify({ manifest: bundle.manifest, meta: bundle.meta, canvas: bundle.canvas })
assert.throws(() => parseProjectFileBytes(new TextEncoder().encode('{}')), /Not a funnypapers/)
assert.equal(parseProjectFileBytes(new TextEncoder().encode(json)).manifest.name, 'Demo')

console.log('projectFile tests passed')