import type { ComponentDef } from './componentStore.ts'
import { expandComponentsInHtml } from './emailTemplates.ts'

const TAG_RE = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g
const SUSPECT_LITERALS = [
  /\bDr\.\s+[A-Z][a-z]+/,
  /€\s?\d/,
  /\$\d+\.\d{2}/,
  /\b[A-Z][a-z]+ [A-Z][a-z]+\b/,
]

export type MergeTagEntry = { tag: string; count: number; sources: string[] }

export type MergeTagLint = {
  tags: MergeTagEntry[]
  hardcoded: Array<{ frame: string; snippet: string }>
  unknownTags: string[]
  glossary: Record<string, string>
}

function collectTagsFromText(text: string, source: string, map: Map<string, Set<string>>) {
  let m: RegExpExecArray | null
  TAG_RE.lastIndex = 0
  while ((m = TAG_RE.exec(text))) {
    const tag = m[1]
    if (!map.has(tag)) map.set(tag, new Set())
    map.get(tag)!.add(source)
  }
}

export function scanMergeTags(
  frames: Array<{ fid: string; title: string; html: string }>,
  components: ComponentDef[],
  glossary: Record<string, string> = {},
): MergeTagLint {
  const map = new Map<string, Set<string>>()
  for (const c of components) {
    collectTagsFromText(c.html, `component:${c.id}`, map)
  }
  for (const f of frames) {
    const expanded = expandComponentsInHtml(f.html)
    collectTagsFromText(expanded, `frame:${f.fid}`, map)
  }
  const tags: MergeTagEntry[] = [...map.entries()]
    .map(([tag, sources]) => ({ tag, count: sources.size, sources: [...sources] }))
    .sort((a, b) => a.tag.localeCompare(b.tag))

  const known = new Set([...Object.keys(glossary), ...tags.map((t) => t.tag)])
  const unknownTags = tags.map((t) => t.tag).filter((t) => !glossary[t] && !t.includes('.'))

  const hardcoded: MergeTagLint['hardcoded'] = []
  for (const f of frames) {
    const text = expandComponentsInHtml(f.html).replace(/<[^>]+>/g, ' ').slice(0, 8000)
    if (text.includes('{{')) continue
    for (const re of SUSPECT_LITERALS) {
      const m = text.match(re)
      if (m) {
        hardcoded.push({ frame: f.fid, snippet: m[0].slice(0, 48) })
        break
      }
    }
  }

  return { tags, hardcoded, unknownTags, glossary }
}