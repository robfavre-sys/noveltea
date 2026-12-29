import { Fragment, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { deleteChapter, editor, get, set, useStore, type ChapterSummary } from '../store'
import { Icon, Modal, Popover } from './ui'

function Notes({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const t = ref.current!
    t.style.height = '0'
    t.style.height = `${t.scrollHeight}px`
  }, [value])
  return <textarea ref={ref} rows={1} aria-label={label} placeholder="Notes" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
}

type CardProps = { chapter: ChapterSummary; index: number; writing: boolean; active: boolean; dragging: boolean; onGrab: (e: PointerEvent, i: number) => void; onMenu: (rect: DOMRect, i: number) => void; onNudge: (i: number, dir: 1 | -1) => void }

function Card({ chapter: c, index, writing, active, dragging, onGrab, onMenu, onNudge }: CardProps) {
  const named = useStore((s) => s.settings.titles === 'named')
  const movable = writing && c.kind === 'chapter'
  return (
    <li className={`card${active ? ' active' : ''}${dragging ? ' dragging' : ''}`} data-card={index} aria-current={active || undefined}
      onClick={(e) => !(e.target as Element).closest('input, textarea, .drag') && editor.goToChapter(index)}
      onContextMenu={(e) => {
        e.preventDefault()
        if (writing) onMenu(new DOMRect(e.clientX, e.clientY, 0, 0), index)
      }}>
      <div className="card-head">
        {named && movable
          ? <input aria-label="Chapter name" value={c.title} placeholder={c.heading} spellCheck={false} onChange={(e) => editor.setTitle(index, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') editor.goToChapter(index)
              }} />
          : <button className="plain card-title">{c.heading}</button>}
        {movable && (
          <button className="plain drag" aria-label={`Move ${c.heading}`} onPointerDown={(e) => onGrab(e, index)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
              e.preventDefault()
              onNudge(index, e.key === 'ArrowUp' ? -1 : 1)
            }}><Icon name="drag" size={18} /></button>
        )}
      </div>
      <Notes label={`Notes for ${c.heading}`} value={c.notes} onChange={(v) => editor.setNotes(index, v)} />
    </li>
  )
}

export function Chapters() {
  const { chapters, active, chaptersOpen, mode } = useStore((s) => s)
  const writing = mode === 'writing'
  const list = useRef<HTMLOListElement>(null)
  const [drag, setDrag] = useState<{ from: number; gap: number } | null>(null)
  const [menu, setMenu] = useState<{ rect: DOMRect; index: number } | null>(null)
  const [confirm, setConfirm] = useState<number | null>(null)

  const first = chapters[0]?.kind === 'prologue' ? 1 : 0
  const afterLast = chapters.at(-1)?.kind === 'epilogue' ? chapters.length - 1 : chapters.length

  const grab = (e: PointerEvent, from: number) => {
    if (e.button) return
    e.preventDefault()
    const handle = e.currentTarget as HTMLElement
    handle.setPointerCapture(e.pointerId)
    let gap = from
    let y = e.clientY
    const place = () => {
      const cards = [...list.current!.querySelectorAll<HTMLElement>('[data-card]')]
      const under = cards.findIndex((c) => {
        const r = c.getBoundingClientRect()
        return y < r.top + r.height / 2
      })
      gap = Math.min(afterLast, Math.max(first, under < 0 ? cards.length : under))
      setDrag({ from, gap })
    }
    const scroll = setInterval(() => {
      const box = list.current!.getBoundingClientRect()
      const by = y < box.top + 40 ? -8 : y > box.bottom - 40 ? 8 : 0
      if (!by) return
      list.current!.scrollTop += by
      place()
    }, 16)
    const move = (ev: globalThis.PointerEvent) => {
      y = ev.clientY
      place()
    }
    const end = (keep: boolean) => () => {
      clearInterval(scroll)
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', drop)
      handle.removeEventListener('pointercancel', cancel)
      setDrag(null)
      if (keep) editor.moveChapter(from, gap)
    }
    const drop = end(true)
    const cancel = end(false)
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', drop)
    handle.addEventListener('pointercancel', cancel)
  }
  const nudge = (i: number, dir: 1 | -1) => {
    const to = dir < 0 ? i - 1 : i + 2
    if (to >= first && to <= afterLast) editor.moveChapter(i, to)
  }
  const askDelete = (i: number) => {
    setMenu(null)
    if (get().chapters[i].words || get().chapters[i].notes.trim()) setConfirm(i)
    else deleteChapter(i)
  }
  const gap = (i: number) => (
    <li className={`gap${drag?.gap === i && drag.from !== i && drag.from !== i - 1 ? ' landing' : ''}`} data-gap={i}
      onDoubleClick={() => writing && i >= first && i <= afterLast && editor.addChapter(i)} />
  )

  return (
    <aside className={`chapters${chaptersOpen ? '' : ' collapsed'}`} aria-label="Chapters">
      <button className="plain toggle" aria-label={chaptersOpen ? 'Collapse chapters' : 'Expand chapters'} aria-expanded={chaptersOpen} onClick={() => set({ chaptersOpen: !chaptersOpen })}>
        <Icon name="menu" size={28} turn={chaptersOpen ? 90 : -90} />
      </button>
      {chaptersOpen && (
        <ol ref={list}>
          {chapters.map((c, i) => (
            <Fragment key={c.id}>
              {gap(i)}
              {i === afterLast && writing && <><li className="new-chapter"><button onClick={() => editor.addChapter(afterLast)}>New chapter</button></li><li className="gap" /></>}
              <Card chapter={c} index={i} writing={writing} active={i === active} dragging={drag?.from === i} onGrab={grab} onNudge={nudge} onMenu={(rect, index) => setMenu({ rect, index })} />
            </Fragment>
          ))}
          {gap(chapters.length)}
          {afterLast === chapters.length && writing && <li className="new-chapter"><button onClick={() => editor.addChapter(afterLast)}>New chapter</button></li>}
        </ol>
      )}
      {menu && <Popover rect={menu.rect} label="Chapter" onClose={() => setMenu(null)}><div className="menu-items"><button onClick={() => askDelete(menu.index)}>Delete chapter</button></div></Popover>}
      {confirm !== null && chapters[confirm] && (
        <Modal title={`Delete ${chapters[confirm].heading}?`} onClose={() => setConfirm(null)}>
          <div className="actions">
            <button onClick={() => setConfirm(null)}>Cancel</button>
            <button className="primary" autoFocus onClick={() => { deleteChapter(confirm); setConfirm(null) }}>Delete</button>
          </div>
        </Modal>
      )}
    </aside>
  )
}
