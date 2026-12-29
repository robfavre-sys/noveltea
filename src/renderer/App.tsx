import { useEffect, useRef, useState } from 'react'
import { Chapters } from './components/Chapters'
import { Dialogs } from './components/Dialogs'
import { Header } from './components/Header'
import { CommentButton, FindBar, Formatting, TextPopover } from './components/Tools'
import { Editor } from './editor/editor'
import { attach, editorChanged, get, save, set, show, startSaving, useStore } from './store'

function shortcuts(e: KeyboardEvent): void {
  const s = get()
  const modal = !!document.querySelector('dialog[open]')
  const ctrl = e.ctrlKey && !e.altKey && !e.shiftKey ? e.key.toLowerCase() : ''
  if (e.key === 'F2') set({ dialog: s.dialog === 'notes' ? null : modal ? s.dialog : 'notes', menuOpen: false })
  else if (ctrl === 's') void save()
  else if (['F1', 'F3', 'F4'].includes(e.key) || ctrl === 'f') {
    if (!modal) {
      if (e.key === 'F1') set({ chaptersOpen: !s.chaptersOpen })
      else if (e.key === 'F3') set({ formattingOpen: !s.formattingOpen })
      else if (e.key === 'F4' && !e.altKey) !s.goal && set({ goalOpen: true })
      else if (ctrl === 'f') {
        if (s.findOpen) window.dispatchEvent(new Event('find-again'))
        set({ findOpen: true })
      }
    }
    if (e.key === 'F4' && e.altKey) return
  } else return
  e.preventDefault()
}

export function App() {
  const host = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const [attached, setAttached] = useState(false)
  const { theme, mode, settings, ready, chaptersOpen, formattingOpen, findOpen } = useStore((s) => s)

  useEffect(() => {
    attach(new Editor(host.current!, scroller.current!, (_, changed) => editorChanged(changed), (clicked) => set({ clicked })))
    setAttached(true)
    window.addEventListener('keydown', shortcuts, true)
    startSaving()
    void window.noveltea.bootstrap().then(show)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  return (
    <div className="app">
      <Header />
      {attached && ready && formattingOpen && <Formatting />}
      <main className={chaptersOpen ? 'with-chapters' : ''}>
        <div ref={scroller} className={`scroller font-${settings.font} size-${settings.size} mode-${mode}`} style={{ opacity: ready ? 1 : 0 }}>
          <div className="page-column" ref={host} />
        </div>
        {attached && ready && <>
          <Chapters />
          {findOpen && <FindBar />}
          <CommentButton />
          <TextPopover />
          <Dialogs />
        </>}
      </main>
    </div>
  )
}
