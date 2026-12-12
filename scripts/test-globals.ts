import { Browser } from 'happy-dom'

const browser = new Browser()
const page = browser.defaultContext.newPage()
const win = page.mainFrame.window

globalThis.DOMParser = win.DOMParser
globalThis.document = win.document
globalThis.HTMLElement = win.HTMLElement
globalThis.Node = win.Node
globalThis.Element = win.Element