import assert from 'node:assert'
import { issueSessionCookie, userFromSessionCookie } from './sessionCookie.mjs'

process.env.SECRETS_KEY = 'test-secret'
const user = { id: 'aaaaaaaa-bbbb-4ccc-dddd-eeeeeeeeeeee', provider: 'google', provider_id: 'sub-1', email: 'a@b.co', name: 'A', avatar: null }
const token = issueSessionCookie(user)
assert.ok(token.startsWith('v1.'))
const back = userFromSessionCookie(token)
assert.equal(back?.id, user.id)
assert.equal(back?.email, user.email)
assert.equal(userFromSessionCookie('tampered'), null)
console.log('sessionCookie tests passed')