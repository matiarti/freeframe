import assert from 'node:assert'
import { contrastRatio, emailButtonLabelColor } from './emailContrast.ts'
import { defaultTokens } from './tokens.ts'

assert.ok(contrastRatio('#ffffff', '#5ea51c') < 4.5)
const text = emailButtonLabelColor('#5ea51c', '#ffffff', defaultTokens)
assert.ok(contrastRatio(text, '#5ea51c') >= 4.5)

console.log('emailContrast tests passed')