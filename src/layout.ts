/** Left design sidebar width + gap to canvas (px). Used when framing edited shapes. */
export const SIDEBAR_W = 320
export const RIGHT_SIDEBAR_W = 360
export const SIDEBAR_COLLAPSED_W = 48
export const SIDEBAR_INSET = 12
export const SIDEBAR_CLEARANCE = SIDEBAR_INSET + SIDEBAR_W + 8
export const RIGHT_SIDEBAR_CLEARANCE = SIDEBAR_INSET + RIGHT_SIDEBAR_W + 8
/** Where tldraw’s top-left menu starts (right of the design column). Keep in sync with index.css. */
export const MENU_OFFSET_LEFT = SIDEBAR_CLEARANCE
export const EDGE_INSET = 12
export const CANVAS_TOP = EDGE_INSET
/** Canvas uses full height; bottom toolbar is hidden. */
export const CANVAS_BOTTOM = EDGE_INSET
export const CHAT_W = RIGHT_SIDEBAR_W