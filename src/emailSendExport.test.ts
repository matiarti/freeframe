import assert from 'node:assert/strict'
import { buildSendManifest } from './emailSendExport.ts'
import { emailProjectSettings } from './emailProjectSettings.ts'

emailProjectSettings.hydrate({
  frameMeta: { f1: { subject: 'Hello', preheader: 'Preview', templateId: 'et1', templateSavedAt: 1 } },
})

const manifest = buildSendManifest(
  [{ fid: 'f1', title: 'Welcome', html: '<p>{{first_name}}</p>', raw: false }],
  new Map([['f1', 'Welcome-f1-send.html']]),
  { esp: 'sendgrid' },
)

assert.equal(manifest.version, 2)
assert.equal(manifest.esp, 'sendgrid')
assert.equal(manifest.frames[0].subject, 'Hello')
assert.equal(manifest.frames[0].filename, 'Welcome-f1-send.html')
console.log('emailSendExport tests passed')