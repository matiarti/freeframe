import assert from 'node:assert'
import { defaultTokens } from './tokens.ts'
import { applyLayoutToStyle, defaultLayout, gridFromAlignment } from './componentLayout.ts'

const tokens = defaultTokens

const style = applyLayoutToStyle({
  ...defaultLayout(),
  flow: 'horizontal',
  width: 'fill',
  height: 'fixed',
  heightPx: 32,
  paddingX: 'var(--space)',
  paddingY: '0',
  gap: 'auto',
  distribute: 'space-between',
  cross: 'center',
}, tokens)
assert.equal(style.width, '100%')
assert.match(style.padding, /var\(--space\)/)

const style2 = applyLayoutToStyle({ ...defaultLayout(), flow: 'horizontal', gap: 'auto', distribute: 'space-between', cross: 'center' }, tokens)
assert.equal(style2['justify-content'], 'space-between')

assert.equal(gridFromAlignment('center', 'center'), 4)

console.log('componentLayout tests passed')