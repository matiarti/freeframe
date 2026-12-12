import assert from 'node:assert'
import { distHex, elementKind, nearestColorVar, toHex } from './foundationColor.ts'

const tokens = {
  colorBg: '#f7f6f3',
  colorSurface: '#ffffff',
  colorText: '#16161a',
  colorMuted: '#6b6b76',
  colorPrimary: '#5b4cf0',
  colorPrimaryText: '#ffffff',
  colorBorder: '#e4e2dc',
}

assert.equal(toHex('rgb(22, 22, 26)'), '#16161a')
assert.equal(toHex('rgba(0,0,0,0)'), null)
assert.equal(nearestColorVar('#16161a', tokens), '--color-text')
assert.equal(nearestColorVar('#5b4cf0', tokens), '--color-primary')
assert.ok(distHex('#000000', '#ffffff') > distHex('#16161a', '#17171b'))
assert.equal(elementKind({ tagName: 'BUTTON', getAttribute: () => null, className: '' }), 'button')
assert.equal(elementKind({ tagName: 'H1', getAttribute: () => null, className: '' }), 'heading')
console.log('foundationColor tests passed')