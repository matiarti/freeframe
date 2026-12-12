import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const kits = join(root, 'src/emailComponentKits.ts')
const src = readFileSync(kits, 'utf8')
assert.match(src, /EMAIL_BUTTON_MASTER_HTML/, 'email button kit present')
assert.match(src, /EMAIL_SHELL_MASTER_HTML/, 'email shell kit present')
assert.match(src, /data-pf-part="cta"/, 'email CTA uses anchor part')
assert.match(src, /\{\{unsubscribe_url\}\}/, 'shell footer merge tags')
console.log('email-html-snapshot checks passed')