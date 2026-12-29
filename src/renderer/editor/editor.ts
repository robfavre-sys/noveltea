import { selectAll, toggleMark } from 'prosemirror-commands'
import { closeHistory, history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history'
import { keymap } from 'prosemirror-keymap'
import type { MarkType } from 'prosemirror-model'
import { EditorState, Plugin, TextSelection, type Command, type Transaction } from 'prosemirror-state'
import { EditorView } from 'prosemirror-view'
import { newChapter, newId, type ChapterJSON, type ChapterKind, type DocJSON, type Mode, type TitleChoice } from '../../shared/types'
import { cleanSlice, plainText } from './clipboard'
import { editingKeys, navigationPlugin } from './navigation'
import { pagesKey, pagesOf, pagesPlugin, placeOf } from './pages'
import { schema } from './schema'
import { searchKey, searchPlugin, type SearchRequest } from './search'
import { Speller, type Misspelling } from './spelling'

const UNDO_LIMIT = 20
const NOTE = 'note' // Marks changes to notes and comments, which Editing mode allows and undo skips.

export type Listener = (state: EditorState, docChanged: boolean) => void
export type ClickInfo = { misspelling: Misspelling | null; comments: string[]; rect: DOMRect }

/** A document never holds two chapters with the same id, or one without an id. */
const uniqueIds = new Plugin({
  appendTransaction(trs, _, state) {
    if (!trs.some((t) => t.docChanged)) return null
    const seen = new Set<string>()
    const tr = state.tr
    state.doc.forEach((c, pos) => {
      if (!c.attrs.id || seen.has(c.attrs.id)) tr.setNodeAttribute(pos, 'id', newId())
      seen.add(c.attrs.id)
    })
    return tr.docChanged ? tr : null
  }
})

const limitedUndo: Command = (state, dispatch) => redoDepth(state) >= UNDO_LIMIT || undo(state, dispatch)

export class Editor {
  readonly view: EditorView
  readonly speller = new Speller()
  private mode: Mode = 'writing'
  private titles: TitleChoice = 'numbered'

  constructor(host: HTMLElement, scroller: HTMLElement, private listen: Listener, private clicked: (info: ClickInfo) => void) {
    this.view = new EditorView(host, {
      state: this.createState({ type: 'doc', content: [newChapter()] }, scroller),
      attributes: { spellcheck: 'false', 'aria-label': 'Manuscript', role: 'textbox', 'aria-multiline': 'true' },
      scrollMargin: 80,
      scrollThreshold: 40,
      dispatchTransaction: (tr) => this.apply(tr),
      transformPasted: (slice) => cleanSlice(slice),
      clipboardTextSerializer: (slice) => plainText(slice),
      handleTextInput: () => this.mode === 'editing',
      handlePaste: () => this.mode === 'editing',
      handleDrop: () => this.mode === 'editing',
      handleDOMEvents: {
        beforeinput: (view, e) => {
          if (this.mode === 'editing' || e.inputType.startsWith('history')) {
            e.preventDefault()
            return true
          }
          // Typed text goes straight into the document. Reading it back from the page can misplace the caret just after focus.
          if (e.inputType !== 'insertText' || !e.data || e.isComposing || view.composing) return false
          e.preventDefault()
          view.dispatch(view.state.tr.insertText(e.data).scrollIntoView())
          return true
        },
        cut: (_, e) => {
          if (this.mode !== 'editing') return false
          e.preventDefault()
          return true
        }
      },
      handleClick: (view, pos, e) => {
        const target = (e.target as Element).closest?.('.misspelled, .comment')
        if (!target || e.button) return false
        const comments = view.state.doc.resolve(pos).marks().concat(view.state.doc.nodeAt(pos)?.marks ?? [])
          .filter((m) => m.type.name === 'comment').map((m) => m.attrs.id as string)
        this.clicked({
          misspelling: this.mode === 'writing' ? this.speller.at(view.state, pos) : null,
          comments: [...new Set(comments)], rect: target.getBoundingClientRect()
        })
        return false
      }
    })
    this.scroller = scroller
  }
  private scroller: HTMLElement

  private createState(doc: DocJSON, scroller: HTMLElement): EditorState {
    const mark = (m: MarkType) => toggleMark(m)
    const { bold, italic, underline } = schema.marks
    return EditorState.create({
      doc: schema.nodeFromJSON(doc),
      plugins: [
        new Plugin({ filterTransaction: (tr) => !tr.docChanged || this.mode === 'writing' || !!tr.getMeta(NOTE) }),
        keymap({
          'Mod-b': mark(bold), 'Mod-i': mark(italic), 'Mod-u': mark(underline),
          'Mod-z': limitedUndo, 'Mod-y': redo, 'Shift-Mod-z': redo, 'Mod-a': selectAll
        }),
        editingKeys(),
        navigationPlugin(() => scroller),
        history({ depth: UNDO_LIMIT }),
        uniqueIds,
        pagesPlugin(this.titles),
        searchPlugin(),
        this.speller.plugin()
      ]
    })
  }

  private apply(tr: Transaction): void {
    const { state, transactions } = this.view.state.applyTransaction(tr)
    if (!transactions.length) return
    this.view.updateState(state)
    this.listen(state, transactions.some((t) => t.docChanged))
  }

  get state(): EditorState { return this.view.state }
  get doc(): DocJSON { return this.view.state.doc.toJSON() as DocJSON }

  load(doc: DocJSON, mode: Mode, titles: TitleChoice, ignored: string[]): void {
    this.mode = mode
    this.titles = titles
    this.view.updateState(this.createState(doc, this.scroller))
    this.speller.setIgnored(ignored)
    this.scroller.scrollTop = 0
    this.listen(this.state, false)
    this.focus()
  }

  setMode(mode: Mode): void { this.mode = mode }
  setTitles(titles: TitleChoice): void {
    this.titles = titles
    this.view.dispatch(this.state.tr.setMeta(pagesKey, titles))
  }
  focus(): void { this.view.focus() }

  run(command: Command): void {
    command(this.state, this.view.dispatch, this.view)
    this.focus()
  }
  format(mark: 'bold' | 'italic' | 'underline'): void { this.run(toggleMark(schema.marks[mark])) }
  isActive(mark: 'bold' | 'italic' | 'underline'): boolean {
    const { from, $from, to, empty } = this.state.selection
    const type = schema.marks[mark]
    return empty ? !!type.isInSet(this.state.storedMarks ?? $from.marks()) : this.state.doc.rangeHasMark(from, to, type)
  }
  isCentered(): boolean { return this.state.selection.$from.parent.attrs.align === 'center' }
  toggleCenter(): void {
    const align = this.isCentered() ? 'left' : 'center'
    this.run((state, dispatch) => {
      const tr = state.tr
      state.doc.nodesBetween(state.selection.from, state.selection.to, (n, pos) => {
        if (n.isTextblock) tr.setNodeAttribute(pos, 'align', align)
      })
      dispatch?.(tr)
      return true
    })
  }
  undo(): void { this.run(limitedUndo) }
  redo(): void { this.run(redo) }
  canUndo(): boolean { return undoDepth(this.state) > 0 && redoDepth(this.state) < UNDO_LIMIT }
  canRedo(): boolean { return redoDepth(this.state) > 0 }

  // Chapters

  private at(index: number) { return pagesOf(this.state).chapters[index] }
  activeChapter(): number { return placeOf(this.state, this.state.selection.head).chapter }

  goToChapter(index: number): void {
    const { pos } = this.at(index)
    this.view.dispatch(this.state.tr.setSelection(TextSelection.near(this.state.doc.resolve(pos + 1), 1)))
    this.showChapter(index)
    this.focus()
  }
  private showChapter(index: number): void {
    const section = this.view.nodeDOM(this.at(index).pos) as HTMLElement
    this.scroller.scrollTop += section.getBoundingClientRect().top - this.scroller.getBoundingClientRect().top
  }

  addChapter(index: number, chapter: ChapterJSON = newChapter(), undoable = true): void {
    const { chapters } = pagesOf(this.state)
    const pos = chapters[index]?.pos ?? this.state.doc.content.size
    const tr = this.state.tr.insert(pos, schema.nodeFromJSON(chapter))
    if (!undoable) tr.setMeta('addToHistory', false)
    if (this.mode === 'editing') return
    this.view.dispatch(closeHistory(tr))
    this.goToChapter(index)
  }

  /** `to` is the gap the chapter lands in, counted before it is lifted out. */
  moveChapter(from: number, to: number): void {
    if (to === from || to === from + 1) return
    const { chapters } = pagesOf(this.state)
    const { node, pos } = chapters[from]
    const target = chapters[to]?.pos ?? this.state.doc.content.size
    const tr = this.state.tr.delete(pos, pos + node.nodeSize)
    const landing = tr.mapping.map(target)
    tr.insert(landing, node)
    tr.setSelection(TextSelection.near(tr.doc.resolve(landing + 1), 1))
    this.view.dispatch(closeHistory(tr))
  }

  deleteChapter(index: number, undoable = true): ChapterJSON {
    const { chapters } = pagesOf(this.state)
    const { node, pos, kind } = chapters[index]
    const tr = this.state.tr
    if (!undoable) tr.setMeta('addToHistory', false)
    const only = kind === 'chapter' && chapters.filter((c) => c.kind === 'chapter').length === 1
    if (only) tr.replaceWith(pos, pos + node.nodeSize, schema.nodeFromJSON(newChapter()))
    else tr.delete(pos, pos + node.nodeSize)
    this.view.dispatch(closeHistory(tr))
    return node.toJSON() as ChapterJSON
  }

  has(kind: ChapterKind): boolean { return pagesOf(this.state).chapters.some((c) => c.kind === kind) }
  setTitle(index: number, title: string): void { this.view.dispatch(this.state.tr.setNodeAttribute(this.at(index).pos, 'title', title)) }
  setNotes(index: number, notes: string): void {
    this.view.dispatch(this.state.tr.setNodeAttribute(this.at(index).pos, 'notes', notes).setMeta('addToHistory', false).setMeta(NOTE, true))
  }

  // Comments

  addComment(id: string): boolean {
    const { from, to, empty } = this.state.selection
    if (empty) return false
    this.view.dispatch(this.state.tr.addMark(from, to, schema.marks.comment.create({ id })).setMeta('addToHistory', false).setMeta(NOTE, true))
    return true
  }
  removeComment(id: string): void {
    this.view.dispatch(this.state.tr.removeMark(0, this.state.doc.content.size, schema.marks.comment.create({ id })).setMeta('addToHistory', false).setMeta(NOTE, true))
  }
  selectionRect(): DOMRect | null {
    const { from, to, empty } = this.state.selection
    if (empty) return null
    const a = this.view.coordsAtPos(from, 1)
    const b = this.view.coordsAtPos(to, -1)
    return new DOMRect(b.right, a.top, 0, b.bottom - a.top)
  }

  // Search and spelling

  get found() { return searchKey.getState(this.state)! }
  search(request: SearchRequest): void {
    this.view.dispatch(this.state.tr.setMeta(searchKey, request))
  }
  findNext(dir: 1 | -1, from = dir > 0 ? this.state.selection.to : this.state.selection.from): void {
    const { matches } = this.found
    if (!matches.length) return
    let i = dir > 0 ? matches.findIndex((m) => m.from >= from) : matches.findLastIndex((m) => m.to <= from)
    if (i < 0) i = dir > 0 ? 0 : matches.length - 1
    const m = matches[i]
    this.view.dispatch(this.state.tr.setSelection(TextSelection.create(this.state.doc, m.from, m.to)).setMeta(searchKey, { current: i }).scrollIntoView())
  }
  replace(from: number, to: number, text: string): void {
    const marks = this.state.doc.resolve(from).marksAcross(this.state.doc.resolve(to)) ?? []
    this.view.dispatch(text ? this.state.tr.replaceWith(from, to, schema.text(text, marks)) : this.state.tr.delete(from, to))
  }
  replaceCurrent(text: string): void {
    const { matches, current } = this.found
    const m = matches[current]
    if (!m) return this.findNext(1)
    this.replace(m.from, m.to, text)
    this.findNext(1, m.from + text.length)
  }
  replaceAll(text: string): void {
    const tr = this.state.tr
    for (const { from, to } of [...this.found.matches].reverse()) {
      const marks = tr.doc.resolve(from).marksAcross(tr.doc.resolve(to)) ?? []
      if (text) tr.replaceWith(from, to, schema.text(text, marks))
      else tr.delete(from, to)
    }
    if (tr.docChanged) this.view.dispatch(closeHistory(tr))
  }
}
