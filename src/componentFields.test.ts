import assert from 'node:assert'
import { parseOverrides, serializeOverrides } from './componentFields.ts'

assert.deepStrictEqual(parseOverrides(serializeOverrides({ f0: 'Go' })), { f0: 'Go' })
assert.deepStrictEqual(parseOverrides('{"x":1,"f1":"ok","f9":""}'), { f1: 'ok' })
assert.equal(serializeOverrides({}), '{}')

console.log('componentFields tests passed')