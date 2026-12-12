import assert from 'node:assert'
import { ensureEmailDocument, looksLikeEmailHtml, normalizeImportedEmailHtml } from './emailDocument.ts'

assert.ok(looksLikeEmailHtml('<table role="presentation" width="600"><tr><td>Hi</td></tr></table>'))
const wrapped = ensureEmailDocument('<html><body><p>Hi</p></body></html>', { lang: 'en', preheader: 'Preview text' })
assert.match(wrapped, /lang="en"/)
assert.match(wrapped, /color-scheme/)
assert.match(wrapped, /Preview text/)

const imported = normalizeImportedEmailHtml('<table><tr><td>x</td></table>', 'email')
assert.match(imported, /lang="en"/)

console.log('emailDocument tests passed')