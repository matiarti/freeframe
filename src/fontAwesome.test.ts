import assert from 'node:assert/strict'
import {
  htmlUsesFontAwesome,
  normalizeFontAwesomeKitId,
  prepareFrameFontAwesome,
} from './fontAwesome.ts'

assert.equal(normalizeFontAwesomeKitId(''), '')
assert.equal(normalizeFontAwesomeKitId('  abcd1234ef  '), 'abcd1234ef')
assert.equal(normalizeFontAwesomeKitId('BE227CE9-E1E9-447D-AB75-174B215046BA'), '')

assert.equal(htmlUsesFontAwesome('<i class="fa-regular fa-envelope"></i>'), true)
assert.equal(htmlUsesFontAwesome('<div class="ico"></div>'), true)
assert.equal(htmlUsesFontAwesome('<p>plain</p>'), false)

const injected = prepareFrameFontAwesome(
  '<html><head></head><body><i class="fa-solid fa-check"></i></body></html>',
)
assert.match(injected, /fa-solid|fontawesome|kit\.fontawesome/)

console.log('fontAwesome.test.ts ok')