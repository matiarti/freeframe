import assert from 'node:assert'
import { applyLogo, logoRenderUri } from './logos.ts'

const lightUri = 'data:image/png;base64,YWJj'
const darkUri = 'data:image/png;base64,ZGFyaw=='
const logo = {
  id: '1',
  kind: 'raster' as const,
  dataUri: lightUri,
  darkDataUri: darkUri,
  w: 120,
  h: 32,
  label: 'Acme',
  score: 1,
}

assert.equal(logoRenderUri(logo, 'light'), lightUri)
assert.equal(logoRenderUri(logo, 'dark'), darkUri)
assert.equal(logoRenderUri({ dataUri: lightUri }, 'dark'), lightUri)

const html = '<img src="{{logo}}" alt="x">'
assert.equal(applyLogo(html, logo, { appearance: 'dark' }), html.replace('{{logo}}', darkUri))
assert.equal(applyLogo(html, logo, { appearance: 'light' }), html.replace('{{logo}}', lightUri))

console.log('logoSvg tests passed')