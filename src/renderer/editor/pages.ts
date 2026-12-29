import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { breakLines, paginate, type ChapterLayout } from '../../shared/layout'
import { headingFor } from '../../shared/manuscript'
import type { ChapterKind, TitleChoice } from '../../shared/types'
import { countWords } from '../../shared/words'

export type Line = { para: number; from: number; end: number; next: boolean }
type Measured = { layout: ChapterLayout; words: number; paraPos: number[]; lines: Line[]; pageStarts: number[] }
export type ChapterInfo = {
  pos: number; id: string; kind: ChapterKind; title: string; notes: string; heading: string; firstPage: number; measured: Measured; node: Node
}
export type PagesState = { chapters: ChapterInfo[]; pages: number; words: number; titles: TitleChoice; set: DecorationSet }

export const pagesKey = new PluginKey<PagesState>('pages')

const paraCache = new WeakMap<Node, { starts: number[]; words: number }>()
const chapterCache = new WeakMap<Node, Measured>()

function measurePara(p: Node) {
  let m = paraCache.get(p)
  if (!m) paraCache.set(p, (m = { starts: breakLines(p.textContent), words: countWords(p.textContent) }))
  return m
}

/** Positions in the result are relative to the chapter's own position. */
function measure(chapter: Node): Measured {
  const cached = chapterCache.get(chapter)
  if (cached) return cached
  const starts: number[][] = []
  const paraPos: number[] = []
  const lines: Line[] = []
  let words = 0
  chapter.forEach((p, off, i) => {
    const m = measurePara(p)
    starts.push(m.starts)
    paraPos.push(off + 1)
    words += m.words
    const text = p.textContent
    m.starts.forEach((from, n) => {
      const next = m.starts[n + 1]
      let end = next ?? text.length
      if (next !== undefined) {
        while (end > from && /\s/.test(text[end - 1])) end--
        if (end === next) end--
      }
      lines.push({ para: i, from: off + 2 + from, end: off + 2 + end, next: next !== undefined })
    })
  })
  const layout = paginate(starts)
  const pageStarts = [0]
  for (const b of layout.breaks) {
    const at = paraPos[b.para] + 1 + b.offset
    let i = pageStarts.at(-1)!
    while (lines[i].para !== b.para || lines[i].from !== at) i++
    pageStarts.push(i)
  }
  const result = { layout, words, paraPos, lines, pageStarts }
  chapterCache.set(chapter, result)
  return result
}

const el = (tag: string, cls: string, ...kids: (HTMLElement | string)[]) => {
  const e = document.createElement(tag)
  e.className = cls
  e.append(...kids)
  return e
}
const number = (n: number, where: string) => el('span', `page-number ${where}`, String(n))
const lineBreak = () => document.createElement('br')

function wanted(c: ChapterInfo, last: boolean): Decoration[] {
  const { pos, firstPage, heading, node, measured: { layout, paraPos } } = c
  const { lines } = c.measured
  const out = [
    Decoration.node(pos, pos + node.nodeSize, { style: `--lines: ${lines.length}; --pages: ${layout.pages}` }, { key: `size:${lines.length}:${layout.pages}` }),
    Decoration.widget(pos + 1, () => el('div', 'chapter-start', number(firstPage, 'top'), el('div', 'chapter-title', heading)), {
      side: -2, key: `start:${firstPage}:${heading}`, ignoreSelection: true
    })
  ]
  let page = firstPage
  let next = 0
  layout.lines.forEach((starts, i) => {
    const at = pos + paraPos[i]
    for (const offset of starts) {
      const b = layout.breaks[next]
      if (b && b.para === i && b.offset === offset) {
        const n = page++
        next++
        out.push(Decoration.widget(offset ? at + 1 + offset : at, () => el('div', 'page-break', number(n, 'bottom'), el('span', 'page-rule'), number(n + 1, 'top')), {
          side: -1, key: `page:${n}`, ignoreSelection: true
        }))
      } else if (offset) out.push(Decoration.widget(at + 1 + offset, lineBreak, { side: -1, key: 'line', ignoreSelection: true }))
    }
  })
  out.push(Decoration.widget(pos + node.nodeSize - 1, () => el('div', 'chapter-end', number(page, 'bottom'), ...(last ? [] : [el('span', 'page-rule')])), {
    side: 1, key: `end:${page}:${last}`, ignoreSelection: true
  }))
  return out
}

const stamp = (d: Decoration) => `${d.from}|${d.spec.key}`

export function describe(doc: Node, titles: TitleChoice): Omit<PagesState, 'set'> {
  const chapters: ChapterInfo[] = []
  let page = 1
  let words = 0
  let n = 0
  doc.forEach((node, pos) => {
    const measured = measure(node)
    const { id, kind, title, notes } = node.attrs
    if (kind === 'chapter') n++
    chapters.push({ pos, id, kind, title, notes, heading: headingFor(kind, title, n, titles), firstPage: page, measured, node })
    page += measured.layout.pages
    words += measured.words
  })
  return { chapters, pages: page - 1, words, titles }
}

export const pagesPlugin = (titles: TitleChoice) =>
  new Plugin<PagesState>({
    key: pagesKey,
    state: {
      init: (_, { doc }) => {
        const info = describe(doc, titles)
        const all = info.chapters.flatMap((c, i) => wanted(c, i === info.chapters.length - 1))
        return { ...info, set: DecorationSet.create(doc, all) }
      },
      apply(tr, old) {
        const choice: TitleChoice = tr.getMeta(pagesKey) ?? old.titles
        if (!tr.docChanged && choice === old.titles) return old
        const info = describe(tr.doc, choice)
        let set = tr.docChanged ? old.set.map(tr.mapping, tr.doc) : old.set
        const before = new Map(old.chapters.map((c, i) => [c.node, { c, last: i === old.chapters.length - 1 }]))
        const remove: Decoration[] = []
        const add: Decoration[] = []
        info.chapters.forEach((c, i) => {
          const last = i === info.chapters.length - 1
          const was = before.get(c.node)
          if (was && was.last === last && was.c.firstPage === c.firstPage && was.c.heading === c.heading && tr.mapping.map(was.c.pos, -1) <= c.pos && set.find(c.pos + 1, c.pos + 1).length) return
          const have = new Map<string, Decoration>()
          for (const d of set.find(c.pos + 1, c.pos + c.node.nodeSize - 1)) {
            if (have.has(stamp(d))) remove.push(d)
            else have.set(stamp(d), d)
          }
          for (const d of wanted(c, last)) if (!have.delete(stamp(d))) add.push(d)
          remove.push(...have.values())
        })
        if (remove.length) set = set.remove(remove)
        if (add.length) set = set.add(tr.doc, add)
        return { ...info, set }
      }
    },
    props: { decorations: (state) => pagesKey.getState(state)!.set }
  })

export const pagesOf = (state: EditorState): PagesState => pagesKey.getState(state)!

export type Place = { chapter: number; line: number }

export function placeOf(state: EditorState, pos: number): Place {
  const { chapters } = pagesOf(state)
  let chapter = chapters.length - 1
  while (chapter > 0 && chapters[chapter].pos >= pos) chapter--
  const { lines } = chapters[chapter].measured
  const rel = pos - chapters[chapter].pos
  let lo = 0
  let hi = lines.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (lines[mid].from <= rel) lo = mid
    else hi = mid - 1
  }
  return { chapter, line: lo }
}

export function lineRange(state: EditorState, { chapter, line }: Place): { from: number; end: number } {
  const c = pagesOf(state).chapters[chapter]
  const l = c.measured.lines[line]
  return { from: c.pos + l.from, end: c.pos + l.end }
}
