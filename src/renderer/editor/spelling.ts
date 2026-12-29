import type { Node } from 'prosemirror-model'
import { Plugin, PluginKey, type EditorState } from 'prosemirror-state'
import { Decoration, DecorationSet, type EditorView } from 'prosemirror-view'
import { changedParagraphs } from './schema'
import SpellWorker from './spelling.worker?worker'

const WORD = /\p{L}[\p{L}\p{M}]*(?:['\u2019]\p{L}+)*/gu
export type Misspelling = { from: number; to: number; word: string }
type SpellState = { set: DecorationSet; typing: { from: number; to: number } | null }

const key = new PluginKey<SpellState>('spelling')

export class Speller {
  private worker = new SpellWorker()
  private verdict = new Map<string, boolean>() // true when recognized
  private pending = new Set<string>()
  private ignored = new Set<string>()
  private timer: number | undefined
  private view: EditorView | null = null
  private requests = new Map<number, (s: string[]) => void>()
  private nextId = 0

  constructor() {
    this.worker.onmessage = ({ data }) => {
      if (data.suggestions) {
        this.requests.get(data.id)?.(data.suggestions)
        this.requests.delete(data.id)
        return
      }
      for (const w of data.checked) this.verdict.set(w, true)
      for (const w of data.wrong) this.verdict.set(w, false)
      if (data.wrong.length) this.refresh()
    }
  }

  setIgnored(words: string[]): void {
    this.ignored = new Set(words)
    this.refresh()
  }
  suggest(word: string): Promise<string[]> {
    const id = ++this.nextId
    this.worker.postMessage({ suggest: word, id })
    return new Promise((done) => this.requests.set(id, done))
  }
  private refresh(): void {
    if (this.view && !this.view.isDestroyed) this.view.dispatch(this.view.state.tr.setMeta(key, true))
  }
  private isWrong(word: string): boolean {
    if (word.length < 2 || this.ignored.has(word)) return false
    const v = this.verdict.get(word)
    if (v === undefined) {
      this.pending.add(word)
      this.timer ??= window.setTimeout(() => {
        this.timer = undefined
        this.worker.postMessage({ check: [...this.pending] })
        this.pending.clear()
      }, 60)
    }
    return v === false
  }

  private marks(p: Node, pos: number, typing: SpellState['typing']): Decoration[] {
    const out: Decoration[] = []
    for (const m of p.textContent.matchAll(WORD)) {
      const from = pos + 1 + m.index
      const to = from + m[0].length
      if (typing && from <= typing.to && to >= typing.from) continue
      if (this.isWrong(m[0])) out.push(Decoration.inline(from, to, { class: 'misspelled' }, { word: m[0] }))
    }
    return out
  }

  at(state: EditorState, pos: number): Misspelling | null {
    const d = key.getState(state)!.set.find(pos, pos)[0]
    return d ? { from: d.from, to: d.to, word: d.spec.word } : null
  }

  plugin(): Plugin {
    const all = (doc: Node, typing: SpellState['typing']) => {
      const out: Decoration[] = []
      doc.descendants((n, pos) => {
        if (!n.isTextblock) return true
        out.push(...this.marks(n, pos, typing))
        return false
      })
      return DecorationSet.create(doc, out)
    }
    return new Plugin<SpellState>({
      key,
      view: (view) => {
        this.view = view
        return { destroy: () => { if (this.view === view) this.view = null } }
      },
      state: {
        init: (_, { doc }) => ({ set: all(doc, null), typing: null }),
        apply: (tr, old, before, after) => {
          if (tr.getMeta(key)) return { set: all(tr.doc, old.typing), typing: old.typing }
          const { head } = after.selection
          let { set, typing } = old
          const redo = (p: Node, pos: number) => {
            set = set.remove(set.find(pos, pos + p.nodeSize)).add(tr.doc, this.marks(p, pos, typing))
          }
          if (tr.docChanged) {
            set = set.map(tr.mapping, tr.doc)
            typing = { from: head, to: head }
            changedParagraphs(before.doc, tr.doc, redo)
          } else if (typing && tr.selectionSet && head !== typing.from) {
            // The caret left the word, so it can be judged now.
            const $was = tr.doc.resolve(typing.from)
            typing = null
            if ($was.parent.isTextblock) redo($was.parent, $was.before())
          }
          return set === old.set && typing === old.typing ? old : { set, typing }
        }
      },
      props: { decorations: (s) => key.getState(s)!.set }
    })
  }
}
