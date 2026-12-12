import assert from 'node:assert/strict'
import { stripScriptsForSandbox } from './sandboxSrcDoc.ts'

const out = stripScriptsForSandbox('<html><body><button onclick="alert(1)">x</button></body></html>')
assert.doesNotMatch(out, /onclick/i)

const nested = stripScriptsForSandbox(
  '<html><body><iframe srcdoc="<body onload=&quot;evil()&quot;></body>"></iframe></body></html>',
)
assert.doesNotMatch(nested, /onload/i)

const scripts = stripScriptsForSandbox('<html><head><script src="a.js"></script></head><body>ok</body></html>')
assert.doesNotMatch(scripts, /<script/i)

console.log('sandboxSrcDoc.test.ts ok')