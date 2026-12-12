import assert from 'node:assert'
import { componentStore, createComponentSlot, fillComponentSlot, injectComponentSlots, instanceTag } from './componentStore.ts'

componentStore.hydrate([{ id: 'c1', name: 'Card', html: '<div>x</div>' }])
assert.equal(componentStore.nextId(), 'c2')
assert.match(instanceTag('c3'), /data-pf-comp="c3"/)

const doc = new DOMParser().parseFromString('<!doctype html><body></body>', 'text/html')
const table = doc.createElement('table')
table.setAttribute('width', '600')
table.setAttribute('style', 'width:600px;margin:0 auto')
table.setAttribute('data-pf-comp', 'c9')
componentStore.upsert({
  id: 'c9',
  name: 'Footer',
  html: '<table width="600" style="width:600px;margin:0 auto"><tr><td>Foot</td></tr></table>',
})
injectComponentSlots(doc)
assert.equal(table.getAttribute('width'), '600')
assert.match(table.getAttribute('style') || '', /600px/)

const footer = createComponentSlot(doc, 'c10', doc.createElement('footer'))
assert.equal(footer.tagName, 'FOOTER')
fillComponentSlot(footer, '<footer style="width:100%"><p>x</p></footer>')
assert.match(footer.getAttribute('style') || '', /width:100%/)
assert.equal(footer.querySelector('p')?.textContent, 'x')

const logoDoc = new DOMParser().parseFromString('<!doctype html><body><div data-pf-comp="c11"></div></body>', 'text/html')
componentStore.upsert({ id: 'c11', name: 'Header', html: '<img src="{{logo}}" alt="Brand" style="height:32px">' })
const logoUri = 'data:image/png;base64,abcd'
injectComponentSlots(logoDoc, {
  logo: { id: '1', kind: 'raster', dataUri: logoUri, w: 120, h: 32, label: 'Brand', score: 1 },
  appearance: 'light',
})
assert.equal(logoDoc.querySelector('img')?.getAttribute('src'), logoUri)

console.log('components tests passed')