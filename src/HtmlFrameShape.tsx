import { BaseBoxShapeUtil, HTMLContainer, T, TLShape, RecordProps } from 'tldraw'
import { Skeleton, Text } from '@fluxui-dev/react'
import { buildSrcDoc, useTokens } from './tokens'
import { useBrand } from './logos'

declare module 'tldraw' {
  interface TLGlobalShapePropsMap {
    'html-frame': {
      w: number
      h: number
      title: string
      html: string
      /** true while a generation request is in flight */
      loading: boolean
      /** true for imported/captured pages: rendered as-is, without the foundation injected */
      raw: boolean
      /** compact description of a captured page, for the AI (stylesheet-free) */
      digest: string
      /** short id the chat uses: f1, f2 … */
      fid: string
    }
  }
}

export type HtmlFrameShape = TLShape<'html-frame'>

const TITLE_H = 32

function FrameView({ shape }: { shape: HtmlFrameShape }) {
  const tokens = useTokens() // re-renders every frame when the foundation changes
  const brand = useBrand()   // ...and when the logo changes
  const { w, h, title, html, loading, raw, fid } = shape.props
  return (
    <HTMLContainer
      style={{
        width: w,
        height: h,
        borderRadius: 8,
        boxShadow: '0 0 0 1px rgba(0,0,0,.12), 0 6px 24px rgba(0,0,0,.08)',
        background: '#fff',
        overflow: 'hidden',
        pointerEvents: 'all',
        position: 'relative',
      }}
    >
      <div
        className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-3 dark:border-white/10 dark:bg-zinc-800"
        style={{ height: TITLE_H }}
      >
        <Text size="sm" variant="subtle" inline className="font-mono">{fid}</Text>
        <Text size="sm" className="truncate">{title}</Text>
        {raw && <Text size="sm" variant="subtle" inline>· {shape.props.digest ? 'captured' : 'imported'}</Text>}
      </div>
      {loading ? (
        <Skeleton.Group animate="shimmer" className="absolute inset-x-0 bottom-0 space-y-4 bg-white p-8 dark:bg-zinc-900" style={{ top: TITLE_H }}>
          <Skeleton.Line size="lg" className="w-1/3" />
          <Skeleton className="h-10 w-3/4" />
          <Skeleton.Line className="w-2/3" />
          <Skeleton.Line className="w-1/2" />
          <Skeleton className="h-24 w-full" />
        </Skeleton.Group>
      ) : (
        // pointer-events none so the canvas can drag/select; interaction toggle comes later
        <iframe
          title={title}
          sandbox=""
          srcDoc={raw ? html : buildSrcDoc(html, tokens, brand.logo)}
          style={{ position: 'absolute', top: TITLE_H, left: 0, width: '100%', height: h - TITLE_H, border: 0, pointerEvents: 'none' }}
        />
      )}
    </HTMLContainer>
  )
}

export class HtmlFrameShapeUtil extends BaseBoxShapeUtil<HtmlFrameShape> {
  static override type = 'html-frame' as const
  static override props: RecordProps<HtmlFrameShape> = {
    w: T.number,
    h: T.number,
    title: T.string,
    html: T.string,
    loading: T.boolean,
    raw: T.boolean,
    digest: T.string,
    fid: T.string,
  }

  getDefaultProps(): HtmlFrameShape['props'] {
    return { w: 480, h: 360, title: 'Frame', html: '', loading: false, raw: false, digest: '', fid: '' }
  }

  component(shape: HtmlFrameShape) {
    return <FrameView shape={shape} />
  }

  override getIndicatorPath(shape: HtmlFrameShape) {
    const path = new Path2D()
    path.rect(0, 0, shape.props.w, shape.props.h)
    return path
  }
}
