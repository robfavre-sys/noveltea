import { useEffect, useRef, useState } from 'react'
import { timeProgress, wordProgress } from '../../shared/goal'
import { editor, get, renameProject, set, setTimeGoal, setWordGoal, useStore } from '../store'
import { burst } from './confetti'
import { Menu } from './Menu'
import { Choices, Icon, Stepper, useDismiss } from './ui'

function ProjectName() {
  const name = useStore((s) => s.name)
  const [draft, setDraft] = useState<string | null>(null)
  if (draft === null) return <button className="plain project-name" onClick={() => setDraft(name)}>{name}</button>
  const finish = (keep: boolean) => {
    setDraft(null)
    if (keep) void renameProject(draft)
    editor.focus()
  }
  return (
    <input className="project-name" aria-label="Project name" autoFocus value={draft} onFocus={(e) => e.target.select()} onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft !== null && finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') finish(false)
      }} />
  )
}

function GoalForm() {
  const last = useStore((s) => s.lastWordGoal)
  const [type, setType] = useState<'time' | 'words'>('words')
  const [words, setWords] = useState(last ?? 500)
  const [hours, setHours] = useState(0)
  const [minutes, setMinutes] = useState(30)
  const ref = useDismiss(true, () => set({ goalOpen: false }))
  const ok = type === 'words' ? words > 0 : hours + minutes > 0
  return (
    <div ref={ref} className="popover goal-form" role="dialog" aria-label="Session goal">
      <form onSubmit={(e) => {
        e.preventDefault()
        if (ok) type === 'words' ? setWordGoal(words) : setTimeGoal(hours * 60 + minutes)
      }}>
        <Choices name="Goal type" value={type} options={[['time', 'Time'], ['words', 'Number of words']]} onChange={setType} />
        {type === 'words'
          ? <div className="row"><Stepper label="Words" value={words} step={100} min={1} max={999999} onChange={setWords} /><span>words</span></div>
          : <div className="row">
              <Stepper label="Hours" value={hours} step={1} min={0} max={23} onChange={setHours} /><span>hours</span>
              <Stepper label="Minutes" value={minutes} step={5} min={0} max={59} onChange={setMinutes} /><span>minutes</span>
            </div>}
        <button className="primary" disabled={!ok}>Set goal</button>
      </form>
    </div>
  )
}

function GoalMeter() {
  const goal = useStore((s) => s.goal)
  const words = useStore((s) => s.words)
  const open = useStore((s) => s.goalOpen)
  const [now, setNow] = useState(Date.now())
  const meter = useRef<HTMLDivElement>(null)
  const timed = goal?.type === 'time'
  useEffect(() => {
    if (!timed) return
    setNow(Date.now())
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [timed, goal])
  const progress = goal?.type === 'words' ? wordProgress(goal.start, words, goal.target) : goal?.type === 'time' ? timeProgress(goal.startedAt, goal.duration, Math.max(now, goal.startedAt)) : 0
  useEffect(() => {
    if (progress < 1 || !get().goal || get().goal!.type === 'done') return
    set({ goal: { type: 'done' } })
    burst(meter.current!.getBoundingClientRect())
  }, [progress])

  return (
    <div className="goal" ref={meter}>
      {!goal && <button className="plain quiet" onClick={() => set({ goalOpen: !open })}>Set a session goal</button>}
      {goal?.type === 'done' && <button className="plain achieved" onClick={() => set({ goal: null })}>Goal achieved!</button>}
      {goal && goal.type !== 'done' && <>
        <span>Goal</span>
        <div className="bar" role="progressbar" aria-label="Goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(progress * 100)}><i style={{ width: `${progress * 100}%` }} /></div>
        <button className="plain" aria-label="Cancel goal" onClick={() => set({ goal: null })}><Icon name="close" size={13} /></button>
      </>}
      {open && !goal && <GoalForm />}
    </div>
  )
}

export function Header() {
  const words = useStore((s) => s.words)
  const pages = useStore((s) => s.pages)
  const status = useStore((s) => s.status)
  const [maximized, setMaximized] = useState(false)
  useEffect(() => window.noveltea.onMaximized(setMaximized), [])
  const act = window.noveltea.windowAction
  return (
    <header className="topbar">
      <Menu />
      <ProjectName />
      {status && <span className={`status${status.error ? ' error' : ''}`} role={status.error ? 'alert' : 'status'} title={status.text}>{status.text}</span>}
      <span className="spring" />
      <GoalMeter />
      <span className="stat">Words: <b>{words.toLocaleString('en-US')}</b></span>
      <span className="stat">Pages: <b>{pages.toLocaleString('en-US')}</b></span>
      <div className="window-controls">
        <button className="plain" aria-label="Minimize" onClick={() => act('minimize')}><Icon name="minimize" size={18} /></button>
        <button className="plain" aria-label={maximized ? 'Restore' : 'Maximize'} onClick={() => act('maximize')}><Icon name={maximized ? 'window' : 'maximize'} size={18} /></button>
        <button className="plain close" aria-label="Close window" onClick={() => act('close')}><Icon name="close" size={18} /></button>
      </div>
    </header>
  )
}
