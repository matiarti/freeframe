#!/usr/bin/env node
/** Copy Font Awesome Pro “web” bundle (classic styles only) into public/fontawesome/. */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const defaultSrc = path.join(process.env.HOME || '', 'Downloads/fontawesome-pro-plus-7.3.1-web')
const src = path.resolve(process.argv[2] || process.env.FA_PRO_SOURCE || defaultSrc)
const dest = path.join(root, 'public/fontawesome')

const CSS = [
  'fontawesome.min.css',
  'solid.min.css',
  'regular.min.css',
  'light.min.css',
  'thin.min.css',
  'duotone.min.css',
  'brands.min.css',
]

const WEBFONTS = [
  'fa-solid-900.woff2',
  'fa-regular-400.woff2',
  'fa-light-300.woff2',
  'fa-thin-100.woff2',
  'fa-duotone-900.woff2',
  'fa-brands-400.woff2',
  'fa-v4compatibility.woff2',
]

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(from, to)
}

if (!fs.existsSync(path.join(src, 'css', 'fontawesome.min.css'))) {
  console.error(`Font Awesome Pro web folder not found: ${src}`)
  console.error('Usage: node scripts/install-fontawesome-pro.mjs [/path/to/fontawesome-pro-*-web]')
  process.exit(1)
}

for (const f of CSS) {
  copyFile(path.join(src, 'css', f), path.join(dest, 'css', f))
}
for (const f of WEBFONTS) {
  const from = path.join(src, 'webfonts', f)
  if (!fs.existsSync(from)) {
    console.warn(`skip missing webfont ${f}`)
    continue
  }
  copyFile(from, path.join(dest, 'webfonts', f))
}

console.log(`Installed Font Awesome Pro to ${dest}`)
console.log('Set FA_PRO=1 in .env and restart dev (or rebuild).')