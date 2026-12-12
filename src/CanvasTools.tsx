import {
  AssetToolbarItem,
  DefaultToolbar,
  DrawToolbarItem,
  EraserToolbarItem,
  FrameToolbarItem,
  HandToolbarItem,
  SelectToolbarItem,
  TextToolbarItem,
} from 'tldraw'

export function CanvasToolsPanel() {
  return (
    <div className="pf-canvas-tools" onPointerDown={(e) => e.stopPropagation()}>
      <DefaultToolbar orientation="horizontal" minItems={8} maxItems={8}>
        <SelectToolbarItem />
        <HandToolbarItem />
        <DrawToolbarItem />
        <EraserToolbarItem />
        <TextToolbarItem />
        <FrameToolbarItem />
        <AssetToolbarItem />
      </DefaultToolbar>
    </div>
  )
}