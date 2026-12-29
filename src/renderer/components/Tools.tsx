import { useEffect, useRef, useState } from 'react'
import { addComment, closePopover, editor, ignoreWord, removeComment, set, setComment, useStore } from '../store'
import { Icon, Popover } from './ui'

export function Formatting() {
  useStore((s) => s.tick)
  const writing = useStore((s) => s.mode === 'writing')
  const tool = (label: string, run: () => void, { on, off }: { on?: boolean; off?: boolean } = {}) => (
    <button key={label} className={on ? 'on' : ''} aria-pressed={on} disabled={off} onMouseDown={(e) => e.preventDefault()} onClick={run}>{label}</button>
  )
  const clip = (action: 'cut' | 'copy' | 'paste') => () => {
    editor.focus()
    window.noveltea.windowAction(action)
  }
  const none = editor.state.selection.empty
  return (
    <div className="formatting" role="toolbar" aria-label="Formatting">
      {tool('Bold', () => editor.format('bold'), { on: editor.isActive('bold'), off: !writing })}
      {tool('Italic', () => editor.format('italic'), { on: editor.isActive('italic'), off: !writing })}
      {tool('Underline', () => editor.format('underline'), { on: editor.isActive('underline'), off: !writing })}
      {tool('Center', () => editor.toggleCenter(), { on: editor.isCentered(), off: !writing })}
      <i />
      {tool('Undo', () => editor.undo(), { off: !writing || !editor.canUndo() })}
      {tool('Redo', () => editor.redo(), { off: !writing || !editor.canRedo() })}
      <i />
      {tool('Cut', clip('cut'), { off: !writing || none })}
      {tool('Copy', clip('copy'), { off: none })}
      {tool('Paste', clip('paste'), { off: !writing })}
      <i />
      {tool('Find', () => set({ findOpen: true }))}
    </div>
  )
}

export function FindBar() {
  useStore((s) => s.tick)
  const writing = useStore((s) => s.mode === 'writing')
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const { from, to, $from, $to } = editor.state.selection
    if (from !== to && $from.sameParent($to) && to - from < 80) setQuery(editor.state.doc.textBetween(from, to))
    const focus = () => input.current?.select()
    setTimeout(focus)
    window.addEventListener('find-again', focus)
    return () => {
      window.removeEventListener('find-again', focus)
      editor.search({ query: '' })
    }
  }, [])
  useEffect(() => {
    editor.search({ query, matchCase, current: -1 })
    if (query) editor.findNext(1, editor.state.selection.from)
  }, [query, matchCase])
  const { matches, current } = editor.found
  const close = () => {
    set({ findOpen: false })
    editor.focus()
  }
  return (
    <div className="find" role="search" onKeyDown={(e) => e.key === 'Escape' && close()}>
      <form onSubmit={(e) => e.preventDefault()}>
        <input ref={input} aria-label="Find" placeholder="Find" value={query} onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && editor.findNext(e.shiftKey ? -1 : 1)} />
        <span className="count" role="status">{query ? `${current + 1} of ${matches.length}` : ''}</span>
        <button type="button" disabled={!matches.length} onClick={() => editor.findNext(-1)}>Previous</button>
        <button type="button" disabled={!matches.length} onClick={() => editor.findNext(1)}>Next</button>
        <button type="button" className="plain" aria-label="Close find" onClick={close}><Icon name="close" size={14} /></button>
      </form>
      {writing && (
        <form onSubmit={(e) => e.preventDefault()}>
          <input aria-label="Replace" placeholder="Replace" value={replacement} onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && editor.replaceCurrent(replacement)} />
          <button type="button" disabled={!matches.length} onClick={() => editor.replaceCurrent(replacement)}>Replace</button>
          <button type="button" disabled={!matches.length} onClick={() => editor.replaceAll(replacement)}>Replace all</button>
        </form>
      )}
      <label><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} />Match case</label>
    </div>
  )
}

/** Suggestions and comments for the text that was clicked. */
export function TextPopover() {
  const clicked = useStore((s) => s.clicked)
  const comments = useStore((s) => s.comments)
  const editing = useStore((s) => s.mode === 'editing')
  const [suggestions, setSuggestions] = useState<string[]>([])
  const wrong = clicked?.misspelling ?? null
  useEffect(() => {
    setSuggestions([])
    let live = true
    if (wrong) void editor.speller.suggest(wrong.word).then((s) => live && setSuggestions(s))
    return () => { live = false }
  }, [wrong])
  if (!clicked) return null
  const shown = comments.filter((c) => clicked.comments.includes(c.id))
  if (!wrong && !shown.length) return null
  return (
    <Popover rect={clicked.rect} label={wrong ? 'Spelling' : 'Comment'} onClose={closePopover}>
      {wrong && (
        <div className="menu-items">
          {suggestions.map((s) => (
            <button key={s} onClick={() => {
              editor.replace(wrong.from, wrong.to, s)
              set({ clicked: null })
              editor.focus()
            }}>{s}</button>
          ))}
          <button className="ignore" onClick={() => ignoreWord(wrong.word)}>Ignore</button>
        </div>
      )}
      {shown.map((c) => editing
        ? <div key={c.id} className="comment-form">
            <textarea aria-label="Comment" autoFocus rows={4} value={c.text} onChange={(e) => setComment(c.id, e.target.value)} />
            <div className="actions"><button onClick={() => removeComment(c.id)}>Delete</button><button className="primary" onClick={closePopover}>Done</button></div>
          </div>
        : <p key={c.id} className="comment-text">{c.text}</p>)}
    </Popover>
  )
}

/** Appears beside highlighted text in Editing mode. */
export function CommentButton() {
  useStore((s) => s.tick)
  const editing = useStore((s) => s.mode === 'editing')
  const busy = useStore((s) => !!s.clicked)
  const [pressed, setPressed] = useState(false)
  const [, redraw] = useState(0)
  useEffect(() => {
    const down = (e: MouseEvent) => (e.target as Element).closest?.('.ProseMirror') && setPressed(true)
    const up = () => setPressed(false)
    const moved = () => redraw((n) => n + 1)
    window.addEventListener('mousedown', down)
    window.addEventListener('mouseup', up)
    window.addEventListener('scroll', moved, true)
    window.addEventListener('resize', moved)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('mouseup', up)
      window.removeEventListener('scroll', moved, true)
      window.removeEventListener('resize', moved)
    }
  }, [])
  const rect = editing && !busy && !pressed ? editor.selectionRect() : null
  if (!rect || rect.bottom < 40 || rect.bottom > innerHeight) return null
  return <button className="comment-button" style={{ left: Math.min(rect.left + 8, innerWidth - 120), top: Math.min(rect.bottom + 6, innerHeight - 44) }} onMouseDown={(e) => e.preventDefault()} onClick={addComment}>Comment</button>
}
