import assert from 'node:assert'
import { migrateEmailProjectData } from './emailProjectMigrate.ts'
import type { ComponentDef } from './componentStore.ts'

const components: ComponentDef[] = [
  { id: 'c4', name: 'Button', html: '<span data-pf-root><span data-pf-field="f0">Pay</span></span>' },
  { id: 'c12', name: 'email-banner', html: '<div data-pf-root><span data-pf-field="f0">body</span></div>', controls: { preset: 'email-banner', props: [], rules: [] } },
  { id: 'c13', name: 'accent-banner', html: '<div data-pf-root style="border-left:4px solid green"><span data-pf-field="f0">accent</span></div>' },
]

const frames = [
  { fid: 'f1', title: 'invite-as-provider', html: '<div data-pf-comp="c13"></div>', raw: false },
  { fid: 'f2', title: 'invite-as-provider', html: '<p>x</p>', raw: false },
]

const { components: next, frames: f2, report } = migrateEmailProjectData(components, frames)
assert.ok(report.upgradedButtons.includes('c4'))
assert.ok(next.find((c) => c.id === 'c4')?.controls?.preset === 'email-button')
assert.ok(report.accentMerged.some((m) => m.from === 'c13' && m.to === 'c12'))
assert.ok(!next.find((c) => c.id === 'c13'))
assert.match(f2[0].html, /data-pf-comp="c12"/)
assert.ok(report.duplicateFrames.length >= 1)

console.log('emailProjectMigrate tests passed')