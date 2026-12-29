import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'

export type Match = { from: number; to: number }
export type SearchState = { query: string; matchCase: boolean; matches: Match[]; current: number; set: DecorationSet }
export type SearchRequest = Partial<Pick<SearchState, 'query' | 'matchCase' | 'current'>>

export const searchKey = new PluginKey<SearchState>('search')

/** Straight and curly quotes match each other, since people type one and manuscripts hold the other. */
const fold = (s: string, matchCase: boolean) => {
  const t = s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  return matchCase ? t : t.replace(/\p{Lu}/gu, (c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c))
}

export function findAll(doc: Node, query: string, matchCase: boolean): Match[] {
  const out: Match[] = []
  const q = fold(query, matchCase)
  if (!q) return out
  doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    const text = fold(n.textContent, matchCase)
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) out.push({ from: pos + 1 + i, to: pos + 1 + i + q.length })
    return false
  })
  return out
}

const empty: SearchState = { query: '', matchCase: false, matches: [], current: -1, set: DecorationSet.empty }

export const searchPlugin = () =>
  new Plugin<SearchState>({
    key: searchKey,
    state: {
      init: () => empty,
      apply(tr, old) {
        const ask: SearchRequest | undefined = tr.getMeta(searchKey)
        if (!ask && (!tr.docChanged || !old.query)) return old
        const next = { ...old, ...ask }
        if (!next.query) return empty
        if (tr.docChanged || next.query !== old.query || next.matchCase !== old.matchCase) next.matches = findAll(tr.doc, next.query, next.matchCase)
        next.current = Math.min(next.current, next.matches.length - 1)
        next.set = DecorationSet.create(tr.doc, next.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === next.current ? 'match current' : 'match' })))
        return next
      }
    },
    props: { decorations: (s) => searchKey.getState(s)!.set }
  })
