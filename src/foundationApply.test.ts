import assert from 'node:assert'
import { defaultTokens } from './tokens.ts'
import { paddingFromComputed, radiusCSSValue, spaceCSSValue } from './foundationCssMap.ts'

const tokens = defaultTokens

assert.equal(spaceCSSValue(16, tokens.space), 'calc(var(--space)*2)')
assert.equal(spaceCSSValue(8, tokens.space), 'var(--space)')
assert.equal(radiusCSSValue(6, tokens), 'calc(var(--radius)*.5)')
assert.equal(radiusCSSValue(12, tokens), 'var(--radius)')

const pad = paddingFromComputed({
  paddingTop: '8px',
  paddingRight: '16px',
  paddingBottom: '8px',
  paddingLeft: '16px',
} as CSSStyleDeclaration, tokens)
assert.equal(pad, 'var(--space) calc(var(--space)*2)')

console.log('foundationApply tests passed')