/** Editable text fields inside component masters + per-instance overrides. */

const FIELD_RE = /^f\d+$/

export function parseOverrides(raw: string | null | undefined): Record<string, string> {
  if (!raw?.trim()) return {}
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(o)) {
      if (FIELD_RE.test(k) && typeof v === 'string' && v !== '') out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

export function serializeOverrides(o: Record<string, string>): string {
  const slim: Record<string, string> = {}
  for (const [k, v] of Object.entries(o)) if (FIELD_RE.test(k) && v !== '') slim[k] = v
  return JSON.stringify(slim)
}

export function stampFields(html: string): string {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  let n = 0
  const used = new Set<string>()
  const next = () => {
    while (used.has('f' + n)) n++
    const id = 'f' + n++
    used.add(id)
    return id
  }
  const walk = (el: Element) => {
    if (el.localName === 'svg') return
    const existing = el.getAttribute('data-pf-field')
    if (existing && FIELD_RE.test(existing)) used.add(existing)
    for (const c of Array.from(el.children)) walk(c)
    if (el.children.length === 0 && (el.textContent || '').trim()) {
      if (!el.hasAttribute('data-pf-field')) el.setAttribute('data-pf-field', next())
    }
  }
  for (const c of Array.from(doc.body.children)) walk(c)
  return doc.body.innerHTML
}

function componentRoot(scope: Element): Element {
  if (scope.hasAttribute('data-pf-root')) return scope
  return scope.querySelector('[data-pf-root]') || scope
}

/** Last non-empty text node under the component root (skips icon/spinner parts). */
function lastLabelTextNode(root: Element): Text | null {
  const walker = root.ownerDocument?.createTreeWalker(root, NodeFilter.SHOW_TEXT) ?? null
  if (!walker) return null
  let last: Text | null = null
  while (walker.nextNode()) {
    const node = walker.currentNode as Text
    const raw = (node.textContent || '').trim()
    if (!raw) continue
    const parent = node.parentElement
    if (!parent || parent.closest('[data-pf-part]')) continue
    if (parent.localName === 'I' && parent.hasAttribute('class')) continue
    last = node
  }
  return last
}

/** Set instance copy on a field — supports masters with bare text next to icons (no `data-pf-field` yet). */
export function setComponentFieldText(scope: Element, field: string, text: string): boolean {
  const root = componentRoot(scope)
  const marked = root.querySelector(`[data-pf-field="${field}"]`) as HTMLElement | null
  if (marked && marked.children.length === 0) {
    marked.textContent = text
    return true
  }
  if (field !== 'f0') return false
  const any = root.querySelector('[data-pf-field]') as HTMLElement | null
  if (any && any.children.length === 0) {
    any.textContent = text
    return true
  }
  const leaves = leafTextNodes(root).filter((el) => !el.closest('[data-pf-part]') && el.localName !== 'I')
  const leaf = leaves[leaves.length - 1]
  if (leaf) {
    leaf.textContent = text
    if (!leaf.hasAttribute('data-pf-field')) leaf.setAttribute('data-pf-field', 'f0')
    return true
  }
  const tn = lastLabelTextNode(root)
  if (tn) {
    tn.textContent = text
    const parent = tn.parentElement
    if (parent && parent !== root && parent.children.length === 0 && !parent.hasAttribute('data-pf-field')) {
      parent.setAttribute('data-pf-field', 'f0')
    }
    return true
  }
  return false
}

export function applyOverrides(root: ParentNode, overrides: Record<string, string>) {
  const scope = root as Element
  if (!scope.querySelector) return
  for (const [field, text] of Object.entries(overrides)) setComponentFieldText(scope, field, text)
}

export function fieldDefaultText(masterHtml: string, fieldId: string): string {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + masterHtml + '</body>', 'text/html')
  const el = doc.querySelector(`[data-pf-field="${fieldId}"]`)
  if (el) return (el.textContent || '').trim()
  if (fieldId === 'f0') {
    const root = doc.body.firstElementChild
    if (root) {
      const leaves = leafTextNodes(root).filter((n) => !n.closest('[data-pf-part]'))
      const t = leaves[leaves.length - 1]?.textContent?.trim()
      if (t) return t
      const tn = lastLabelTextNode(root)
      if (tn?.textContent?.trim()) return tn.textContent.trim()
    }
  }
  return ''
}

export function renderWithOverrides(masterHtml: string, overrides: Record<string, string>): string {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + masterHtml + '</body>', 'text/html')
  applyOverrides(doc.body, overrides)
  return doc.body.innerHTML
}

function leafTextNodes(body: Element): HTMLElement[] {
  const out: HTMLElement[] = []
  const walk = (el: Element) => {
    if (el.localName === 'svg') return
    for (const c of Array.from(el.children)) walk(c)
    if (el.children.length === 0 && (el.textContent || '').trim()) out.push(el as HTMLElement)
  }
  walk(body)
  return out
}

/** Text leaves in document order (ignores empty nodes). */
export function orderedTextLeaves(html: string): string[] {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  return leafTextNodes(doc.body).map((el) => (el.textContent || '').trim()).filter(Boolean)
}

/** `data-pf-field` ids in document order. */
export function orderedFieldIds(html: string): string[] {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html')
  const out: string[] = []
  const walk = (el: Element) => {
    if (el.localName === 'svg') return
    const fid = el.getAttribute('data-pf-field')
    if (fid && FIELD_RE.test(fid) && el.children.length === 0 && (el.textContent || '').trim()) out.push(fid)
    for (const c of Array.from(el.children)) walk(c)
  }
  for (const c of Array.from(doc.body.children)) walk(c)
  return out
}

/** Map source copy onto template fields by position (extra source text is dropped). */
export function positionalFieldOverrides(templateHtml: string, sourceTexts: string[]): Record<string, string> {
  const fields = orderedFieldIds(templateHtml)
  const overrides: Record<string, string> = {}
  fields.forEach((fid, i) => {
    if (sourceTexts[i] !== undefined) overrides[fid] = sourceTexts[i]
  })
  return overrides
}

/** Text leaves in document order (same ordering as `orderedTextLeaves` on expanded HTML). */
export function textLeavesInBody(body: Element): HTMLElement[] {
  return leafTextNodes(body)
}

/** Walk expanded template markup and apply source copy. Component slots get `data-pf-override`; other leaves get `textContent`. */
export function applyCopyToExpandedBody(
  body: Element,
  sourceTexts: string[],
  onCompField: (slot: HTMLElement, field: string, text: string) => void,
) {
  const leaves = textLeavesInBody(body)
  sourceTexts.forEach((text, i) => {
    const leaf = leaves[i]
    if (!leaf || text === undefined) return
    const field = leaf.getAttribute('data-pf-field')
    const slot = leaf.closest('[data-pf-comp]') as HTMLElement | null
    if (slot && field && FIELD_RE.test(field)) onCompField(slot, field, text)
    else leaf.textContent = text
  })
}