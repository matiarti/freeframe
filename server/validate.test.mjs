import assert from 'node:assert'
import { validate, extractHtml } from './validate.mjs'

const ok = '<div style="color:var(--color-text);font-family:var(--font-body);border-radius:var(--radius)">x <a href="#top">t</a></div>'
assert.deepStrictEqual(validate(ok), [], 'clean html passes')
assert.ok(validate('<p style="color:#ff0000">x</p>').length, 'hex rejected')
assert.ok(validate('<p style="color:#fff">x</p>').length, 'short hex rejected')
assert.ok(validate('<p style="background:rgb(1,2,3)">x</p>').length, 'rgb rejected')
assert.ok(validate('<p style="font-family:Inter, sans-serif">x</p>').length, 'font rejected')
assert.ok(validate('<p style="border-radius:16px">x</p>').length, 'literal radius rejected')
assert.deepStrictEqual(validate('<p style="border-radius:50%;font-family:inherit">x</p>'), [], '50% and inherit ok')
assert.ok(validate('<script>1</script><p>x</p>').length, 'script rejected')
assert.ok(validate('<img src="https://x.com/a.png">').length, 'external img rejected')
assert.deepStrictEqual(validate('<p style="background:color-mix(in srgb,var(--color-primary) 10%,transparent)">x</p>'), [], 'color-mix ok')
assert.strictEqual(extractHtml('Sure!\n```html\n<!doctype html><html><head><style>a{}</style></head><body><p>hi</p></body></html>\n```'), '<style>a{}</style>\n<p>hi</p>')
console.log('validator tests passed')

import { simplifyHtml } from './simplify.mjs'
const messy = '<html><script>alert(1)</script><!-- c --><body>\n\n  <p>hi</p><img src="data:image/png;base64,' + 'A'.repeat(500) + '"><svg>' + '<path d="M0 0"/>'.repeat(80) + '</svg></body></html>'
const out = simplifyHtml(messy)
assert.ok(!/script|alert|<!--|AAAA|<path/.test(out), 'scripts, comments, base64 and heavy svg removed')
assert.ok(/<p>hi<\/p>/.test(out), 'content kept')
assert.ok(simplifyHtml('x'.repeat(100000), 1000).length < 1100, 'truncates')
console.log('simplify tests passed')
