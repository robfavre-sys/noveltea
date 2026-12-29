import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import closeUrl from '../assets/icons/close.svg'
import dragUrl from '../assets/icons/drag.svg'
import maximizeUrl from '../assets/icons/maximize.svg'
import menuUrl from '../assets/icons/menu.svg'
import minimizeUrl from '../assets/icons/minimize.svg'
import windowUrl from '../assets/icons/window.svg'

const URLS = { close: closeUrl, drag: dragUrl, maximize: maximizeUrl, menu: menuUrl, minimize: minimizeUrl, window: windowUrl }
/** Artwork from assets/, tinted to the theme. Rotating the menu triangle gives the other arrows. */
export const Icon = ({ name, size = 16, turn = 0 }: { name: keyof typeof URLS; size?: number; turn?: number }) => (
  <span className="icon" aria-hidden style={{ width: size, height: size, maskImage: `url("${URLS[name]}")`, transform: turn ? `rotate(${turn}deg)` : undefined }} />
)

export function Modal({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
  }, [])
  return (
    <dialog ref={ref} className={`modal ${className}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => e.target === ref.current && onClose()}>
      <div className="modal-body">
        <header><h2>{title}</h2><button className="plain" aria-label="Close" onClick={onClose}><Icon name="close" /></button></header>
        {children}
      </div>
    </dialog>
  )
}

/** Closes on Escape or a press anywhere else. */
export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!open) return
    const press = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) latest.current()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') latest.current()
    }
    window.addEventListener('mousedown', press, true)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])
  return ref
}

/** A small panel placed under an anchor and kept inside the window. */
export function Popover({ rect, onClose, label, children }: { rect: { left: number; top: number; bottom: number }; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useDismiss(true, onClose)
  const [at, setAt] = useState({ left: rect.left, top: rect.bottom + 6 })
  useLayoutEffect(() => {
    const { width, height } = ref.current!.getBoundingClientRect()
    const below = rect.bottom + 6
    setAt({
      left: Math.max(8, Math.min(rect.left, innerWidth - width - 8)),
      top: below + height > innerHeight - 8 ? Math.max(48, rect.top - height - 6) : below
    })
  }, [rect, children])
  return <div ref={ref} className="popover" role="dialog" aria-label={label} style={at}>{children}</div>
}

export function Choices<T extends string>({ name, value, options, onChange, disabled }: { name: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div className="choices" role="radiogroup" aria-label={name}>
      {options.map(([v, label]) => (
        <label key={v}><input type="radio" name={name} checked={v === value} disabled={disabled} onChange={() => onChange(v)} /><span>{label}</span></label>
      ))}
    </div>
  )
}

export function Stepper({ label, value, step, min, max, onChange }: { label: string; value: number; step: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText((t) => (Number(t) === value ? t : String(value))), [value])
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  const change = (n: number) => {
    onChange(clamp(n))
    setText(String(clamp(n)))
  }
  return (
    <div className="stepper">
      <input aria-label={label} inputMode="numeric" value={text}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, '').slice(0, 6)
          setText(t)
          if (t) onChange(clamp(Number(t)))
        }}
        onBlur={() => setText(String(value))}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          change(value + (e.key === 'ArrowUp' ? step : -step))
        }} />
      <span>
        <button type="button" className="plain" aria-label={`More ${label.toLowerCase()}`} onClick={() => change(value + step)}><Icon name="menu" size={20} turn={180} /></button>
        <button type="button" className="plain" aria-label={`Fewer ${label.toLowerCase()}`} onClick={() => change(value - step)}><Icon name="menu" size={20} /></button>
      </span>
    </div>
  )
}
