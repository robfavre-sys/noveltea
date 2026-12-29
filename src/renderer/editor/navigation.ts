import { chainCommands, deleteSelection, joinBackward, joinForward, splitBlock } from 'prosemirror-commands'
import { closeHistory } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import { Plugin, TextSelection, type Command, type EditorState } from 'prosemirror-state'
import type { EditorView } from 'prosemirror-view'
import { lineRange, pagesOf, placeOf, type Place } from './pages'

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' })

const nextGrapheme = (text: string, at: number) => at + (graphemes.segment(text.slice(at, at + 64))[Symbol.iterator]().next().value?.segment.length ?? 0)
function previousGrapheme(text: string, at: number): number {
  let start = Math.max(0, at - 64)
  for (const s of graphemes.segment(text.slice(start, at))) if (start + s.segment.length < at) start += s.segment.length
  return start
}
const RUN_RIGHT = /^(?:[\p{L}\p{N}\p{M}'\u2019]+|[^\s\p{L}\p{N}]+)?\s*/u
const RUN_LEFT = /(?:[\p{L}\p{N}\p{M}'\u2019]+|[^\s\p{L}\p{N}]+)?\s*$/u

/** The next caret position left or right, crossing paragraph and chapter edges. */
export function step(state: EditorState, pos: number, dir: 1 | -1, word: boolean): number {
  const $pos = state.doc.resolve(pos)
  const text = $pos.parent.textContent
  const at = $pos.parentOffset
  if (dir > 0 && at < text.length) return $pos.start() + (word ? at + RUN_RIGHT.exec(text.slice(at))![0].length : nextGrapheme(text, at))
  if (dir < 0 && at > 0) return $pos.start() + (word ? at - RUN_LEFT.exec(text.slice(0, at))![0].length : previousGrapheme(text, at))
  const next = TextSelection.findFrom(state.doc.resolve(dir > 0 ? $pos.after() : $pos.before()), dir, true)
  return next ? next.head : pos
}

/** The position in a line closest to a horizontal screen coordinate. */
function closest(view: EditorView, { from, end }: { from: number; end: number }, x: number): number {
  let lo = from
  let hi = end
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (view.coordsAtPos(mid, 1).left < x) lo = mid + 1
    else hi = mid
  }
  if (lo > from && Math.abs(view.coordsAtPos(lo - 1, 1).left - x) < Math.abs(view.coordsAtPos(lo, lo === end ? -1 : 1).left - x)) lo--
  return lo
}

function byLines(state: EditorState, place: Place, delta: number): Place | null {
  const { chapters } = pagesOf(state)
  const { chapter, line } = place
  const next = line + delta
  if (next >= 0 && next < chapters[chapter].measured.lines.length) return { chapter, line: next }
  const other = chapter + delta
  if (!chapters[other]) return null
  return { chapter: other, line: delta > 0 ? 0 : chapters[other].measured.lines.length - 1 }
}

function byPages(state: EditorState, { chapter, line }: Place, delta: number): Place | null {
  const { chapters } = pagesOf(state)
  const { pageStarts } = chapters[chapter].measured
  const page = pageStarts.findLastIndex((s) => s <= line)
  const within = line - pageStarts[page]
  let c = chapter
  let p = page + delta
  if (p < 0) p = (chapters[--c]?.measured.pageStarts.length ?? 0) - 1
  else if (p >= pageStarts.length) {
    c++
    p = 0
  }
  if (!chapters[c]) return null
  const m = chapters[c].measured
  return { chapter: c, line: Math.min(m.pageStarts[p] + within, (m.pageStarts[p + 1] ?? m.lines.length) - 1) }
}

export function navigationPlugin(scroller: () => HTMLElement | null): Plugin {
  let goalX: number | null = null
  let moving = false
  let press: { x: number; y: number } | null = null

  const go = (view: EditorView, head: number, extend: boolean, scroll = true) => {
    const { state } = view
    const tr = state.tr.setSelection(TextSelection.create(state.doc, extend ? state.selection.anchor : head, head))
    view.dispatch(scroll ? tr.scrollIntoView() : tr)
  }

  const vertical = (view: EditorView, target: Place | null, edge: number, extend: boolean, page: boolean) => {
    const { state } = view
    const { head } = state.selection
    const before = view.coordsAtPos(head, 1)
    goalX ??= before.left
    moving = true
    if (!target) go(view, edge, extend)
    else {
      const pos = closest(view, lineRange(state, target), goalX)
      go(view, pos, extend, !page)
      const box = scroller()
      if (page && box) box.scrollTop += view.coordsAtPos(pos, 1).top - before.top
    }
    moving = false
  }

  return new Plugin({
    view: () => ({
      update(view, old) {
        if (!moving && !old.selection.eq(view.state.selection)) goalX = null
      }
    }),
    props: {
      handleKeyDown(view, e) {
        if (e.altKey || e.metaKey || e.isComposing) return false
        const { state } = view
        const { head, from, to, empty } = state.selection
        const { doc } = state
        const first = TextSelection.atStart(doc).head
        const last = TextSelection.atEnd(doc).head
        switch (e.key) {
          case 'ArrowLeft':
          case 'ArrowRight': {
            const right = e.key === 'ArrowRight'
            if (!empty && !e.shiftKey && !e.ctrlKey) go(view, right ? Math.min(to, last) : Math.max(from, first), false)
            else go(view, step(state, head, right ? 1 : -1, e.ctrlKey), e.shiftKey)
            break
          }
          case 'ArrowUp':
          case 'ArrowDown': {
            const down = e.key === 'ArrowDown'
            if (e.ctrlKey) {
              const $head = doc.resolve(head)
              go(view, down ? step(state, $head.end(), 1, false) : $head.parentOffset ? $head.start() : doc.resolve(step(state, head, -1, false)).start(), e.shiftKey)
            } else vertical(view, byLines(state, placeOf(state, head), down ? 1 : -1), down ? last : first, e.shiftKey, false)
            break
          }
          case 'PageUp':
          case 'PageDown': {
            const down = e.key === 'PageDown'
            vertical(view, byPages(state, placeOf(state, head), down ? 1 : -1), down ? last : first, e.shiftKey, true)
            break
          }
          case 'Home':
            go(view, e.ctrlKey ? first : lineRange(state, placeOf(state, head)).from, e.shiftKey)
            break
          case 'End':
            go(view, e.ctrlKey ? last : lineRange(state, placeOf(state, head)).end, e.shiftKey)
            break
          case 'Tab':
            break
          default:
            return false
        }
        e.preventDefault()
        return true
      },
      handleDOMEvents: {
        mousedown: (_, e) => {
          press = { x: e.clientX, y: e.clientY }
          return false
        },
        mouseup: (view, e) => {
          const at = press
          press = null
          if (!at || e.shiftKey || Math.abs(e.clientX - at.x) + Math.abs(e.clientY - at.y) > 3) return false
          // A click past the end of a line resolves to the start of the next one, so step back over the space.
          setTimeout(() => {
            const { selection } = view.state
            if (view.isDestroyed || !selection.empty) return
            const place = placeOf(view.state, selection.head)
            const line = lineRange(view.state, place)
            if (line.from !== selection.head || place.line === 0) return
            const above = lineRange(view.state, { ...place, line: place.line - 1 })
            if (above.end >= line.from || view.state.doc.resolve(above.end).parent !== view.state.doc.resolve(line.from).parent) return
            if (e.clientY < view.coordsAtPos(selection.head, 1).top - 2) go(view, above.end, false, false)
          })
          return false
        }
      }
    }
  })
}

const erase = (dir: 1 | -1, word: boolean): Command => (state, dispatch) => {
  const { $head, empty, head } = state.selection
  if (!empty) return false
  const inside = dir > 0 ? $head.parentOffset < $head.parent.content.size : $head.parentOffset > 0
  if (!inside) return false
  const to = step(state, head, dir, word)
  dispatch?.(state.tr.delete(Math.min(head, to), Math.max(head, to)).scrollIntoView())
  return true
}
const swallow: Command = () => true

export const editingKeys = () => {
  const back = (word: boolean) => chainCommands(deleteSelection, erase(-1, word), joinBackward, swallow)
  const forward = (word: boolean) => chainCommands(deleteSelection, erase(1, word), joinForward, swallow)
  // Each paragraph is its own undo step, however fast it was typed.
  const enter = chainCommands((state, dispatch) => splitBlock(state, dispatch && ((tr) => dispatch(closeHistory(tr)))), swallow)
  return keymap({
    Backspace: back(false), 'Shift-Backspace': back(false), 'Mod-Backspace': back(true),
    Delete: forward(false), 'Mod-Delete': forward(true),
    Enter: enter, 'Shift-Enter': enter, 'Mod-Enter': swallow
  })
}
