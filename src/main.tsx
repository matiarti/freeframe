import { createRoot } from 'react-dom/client'
import { Tldraw, Editor, Box, createShapeId, type TLComponents } from 'tldraw'
import { FluxProvider } from '@fluxui-dev/react'
import 'tldraw/tldraw.css'
import './index.css'
import { HtmlFrameShapeUtil } from './HtmlFrameShape'
import { FoundationPanel } from './FoundationPanel'
import { ChatPanel } from './ChatPanel'
import { BrowserShapeUtil } from './BrowserShape'
import { closeConn } from './browserClient'
import { ImportDialog } from './ImportDialog'
import { sampleHero, samplePricing } from './samples'
import { focusBounds } from './canvas'
import * as logos from './logos'

const shapeUtils = [HtmlFrameShapeUtil, BrowserShapeUtil]
// tldraw's own style panel (colors, dash, size…) does nothing for HTML frames and sat on top of the chat panel
const components: TLComponents = { StylePanel: null }

function onMount(editor: Editor) {
  // follow the OS light/dark setting, like Flux does
  editor.user.updateUserPreferences({ colorScheme: 'system' })
  if (import.meta.env.DEV) { (window as any).__editor = editor; (window as any).__logos = logos } // for end-to-end tests
  // a canvas browser owns a live Chrome tab on the server: release it when the shape is deleted
  editor.sideEffects.registerAfterDeleteHandler('shape', (shape) => { if (shape.type === 'browser-frame') closeConn(shape.id) })
  const fit = () => focusBounds(editor, new Box(0, 0, 1100, 380), false) // clear of both side panels
  if (editor.getCurrentPageShapes().length) return fit()
  editor.createShapes([
    { id: createShapeId(), type: 'html-frame', x: 0, y: 0, props: { w: 520, h: 380, title: 'Hero (source)', html: sampleHero, fid: 'f1' } },
    { id: createShapeId(), type: 'html-frame', x: 580, y: 0, props: { w: 520, h: 380, title: 'Pricing (source)', html: samplePricing, fid: 'f2' } },
  ] as any)
  fit()
}

createRoot(document.getElementById('root')!).render(
  <FluxProvider>
    <div style={{ position: 'fixed', inset: 0 }}>
      <Tldraw shapeUtils={shapeUtils} components={components} onMount={onMount}>
        <FoundationPanel />
        <ChatPanel />
        <ImportDialog />
      </Tldraw>
    </div>
  </FluxProvider>
)
