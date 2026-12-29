import { useSyncExternalStore } from 'react'
import { newId, type ChapterKind, type Comment, type Mode, type OpenedProject, type Project, type ProjectSettings, type Theme, type VersionInfo } from '../shared/types'
import { FORMAT } from '../shared/types'
import type { ClickInfo, Editor } from './editor/editor'
import { pagesOf } from './editor/pages'

export type Goal = { type: 'words'; target: number; start: number } | { type: 'time'; duration: number; startedAt: number } | { type: 'done' }
export type Dialog = 'notes' | 'export' | 'versions' | 'settings' | 'credits'
export type ChapterSummary = { id: string; kind: ChapterKind; title: string; notes: string; heading: string; words: number }

type Saved = { settings: ProjectSettings; mode: Mode; notes: string; comments: Comment[]; ignoredWords: string[]; lastWordGoal: number | null; setAside: Project['setAside'] }
export type State = Saved & {
  ready: boolean
  name: string
  versions: VersionInfo[]
  theme: Theme
  chapters: ChapterSummary[]
  words: number
  pages: number
  active: number
  tick: number // Changes with every editor update, for the formatting panel and find bar
  chaptersOpen: boolean
  formattingOpen: boolean
  menuOpen: boolean
  findOpen: boolean
  goalOpen: boolean
  dialog: Dialog | null
  goal: Goal | null
  status: { text: string; error: boolean } | null
  clicked: ClickInfo | null
}

const theme = (new URLSearchParams(location.search).get('theme') ?? 'standard') as Theme

let state: State = {
  ready: false, name: '', versions: [], theme, chapters: [], words: 0, pages: 1, active: 0, tick: 0,
  settings: { font: 'times', size: 'standard', titles: 'numbered' }, mode: 'writing', notes: '', comments: [], ignoredWords: [], lastWordGoal: null, setAside: {},
  chaptersOpen: true, formattingOpen: false, menuOpen: false, findOpen: false, goalOpen: false, dialog: null, goal: null, status: null, clicked: null
}
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn))

export const get = () => state
export function set(patch: Partial<State>): void {
  state = { ...state, ...patch }
  listeners.forEach((fn) => fn())
}
export const useStore = <T>(pick: (s: State) => T): T => useSyncExternalStore(subscribe, () => pick(state))

let revision = 0
let savedRevision = 0
/** Changes something stored in the project file. */
export function edit(patch: Partial<Saved & Pick<State, 'clicked'>>): void {
  revision++
  set(patch)
}

export let editor: Editor
export function attach(e: Editor): void {
  editor = e
  window.editor = e
}

export function editorChanged(docChanged: boolean): void {
  if (docChanged) revision++
  const s = editor.state
  const { chapters, words, pages } = pagesOf(s)
  const last = state.chapters
  const summary = chapters.map((c, i): ChapterSummary => {
    const was = last[i]
    if (was && was.id === c.id && was.title === c.title && was.notes === c.notes && was.heading === c.heading && was.kind === c.kind && was.words === c.measured.words) return was
    return { id: c.id, kind: c.kind, title: c.title, notes: c.notes, heading: c.heading, words: c.measured.words }
  })
  const same = summary.length === last.length && summary.every((c, i) => c === last[i])
  set({
    chapters: same ? last : summary, words, pages, active: editor.activeChapter(), tick: state.tick + 1,
    ...(docChanged && state.clicked && { clicked: null })
  })
}

const project = (): Project => {
  const { settings, mode, notes, comments, ignoredWords, lastWordGoal, setAside } = state
  return { format: FORMAT, doc: editor.doc, settings, mode, notes, comments, ignoredWords, lastWordGoal, setAside }
}

// Status messages

let statusTimer: number | undefined
function say(text: string): void {
  clearTimeout(statusTimer)
  set({ status: { text, error: false } })
  statusTimer = window.setTimeout(() => state.status?.text === text && set({ status: null }), 2500)
}

// Files

export async function save(): Promise<boolean> {
  if (!state.ready) return true
  if (revision === savedRevision && !state.status?.error) return true
  const at = revision
  const result = await window.noveltea.save(project())
  if (result.ok) {
    savedRevision = Math.max(savedRevision, at)
    if (state.status?.error) set({ status: null })
    return true
  }
  clearTimeout(statusTimer)
  set({ status: { text: `Not saved: ${result.error}`, error: true } })
  return false
}

export function show(opened: OpenedProject): void {
  const { name, versions, project: p } = opened
  set({
    ready: true, name, versions, settings: p.settings, mode: p.mode, notes: p.notes, comments: p.comments, ignoredWords: p.ignoredWords,
    lastWordGoal: p.lastWordGoal, setAside: p.setAside, goal: null, goalOpen: false, dialog: null, findOpen: false, clicked: null, status: null, chapters: []
  })
  editor.load(p.doc, p.mode, p.settings.titles, p.ignoredWords)
  savedRevision = ++revision
}

/** Saves the current project before another takes its place, and stays put if that fails. */
async function replaceWith(next: () => Promise<OpenedProject | null>): Promise<void> {
  set({ menuOpen: false })
  if (!(await save())) return
  const opened = await next()
  if (opened) show(opened)
  else editor.focus()
}
export const newProject = () => replaceWith(() => window.noveltea.newProject())
export const openProject = (path?: string) => replaceWith(() => window.noveltea.openProject(path))
export const importProject = () => replaceWith(() => window.noveltea.importProject())
export const restoreVersion = (id: string) => replaceWith(() => window.noveltea.restoreVersion(project(), id))

export async function saveVersion(): Promise<void> {
  set({ menuOpen: false })
  const at = revision
  const versions = await window.noveltea.saveVersion(project())
  if (!versions) return
  savedRevision = Math.max(savedRevision, at)
  set({ versions })
  say('Version saved')
}
export async function renameProject(name: string): Promise<void> {
  if (!name.trim() || name.trim() === state.name) return
  const result = await window.noveltea.rename(name)
  if ('name' in result) set({ name: result.name })
  else say(result.error)
}
export const exportProject = (...args: [Parameters<typeof window.noveltea.exportFile>[1], Parameters<typeof window.noveltea.exportFile>[2]]) => window.noveltea.exportFile(project(), ...args)
export const printProject = (range: Parameters<typeof window.noveltea.print>[1]) => window.noveltea.print(project(), range)

// Settings

export function setTheme(next: Theme): void {
  set({ theme: next })
  window.noveltea.setTheme(next)
}
export function setMode(mode: Mode): void {
  editor.setMode(mode)
  edit({ mode, clicked: null })
}
export function setSettings(patch: Partial<ProjectSettings>): void {
  edit({ settings: { ...state.settings, ...patch } })
  if (patch.titles) editor.setTitles(patch.titles)
}
export function setSpecial(kind: 'prologue' | 'epilogue', on: boolean): void {
  if (state.mode === 'editing' || editor.has(kind) === on) return
  if (on) {
    const kept = state.setAside[kind]
    editor.addChapter(kind === 'prologue' ? 0 : state.chapters.length, kept ?? { type: 'chapter', attrs: { id: newId(), kind, title: '', notes: '' }, content: [{ type: 'paragraph' }] }, false)
    edit({ setAside: { ...state.setAside, [kind]: undefined } })
  } else {
    const removed = editor.deleteChapter(state.chapters.findIndex((c) => c.kind === kind), false)
    edit({ setAside: { ...state.setAside, [kind]: removed } })
  }
}
export function deleteChapter(index: number): void {
  const { kind } = state.chapters[index]
  if (kind === 'chapter') editor.deleteChapter(index)
  else setSpecial(kind, false)
}
export function ignoreWord(word: string): void {
  edit({ ignoredWords: [...state.ignoredWords, word], clicked: null })
  editor.speller.setIgnored(state.ignoredWords)
}

// Comments

export function addComment(): void {
  const rect = editor.selectionRect()
  const id = newId()
  if (!rect || !editor.addComment(id)) return
  edit({ comments: [...state.comments, { id, text: '', created: Date.now() }], clicked: { misspelling: null, comments: [id], rect } })
}
export const setComment = (id: string, text: string) => edit({ comments: state.comments.map((c) => (c.id === id ? { ...c, text } : c)) })
export function removeComment(id: string): void {
  editor.removeComment(id)
  const left = state.clicked?.comments.filter((c) => c !== id) ?? []
  edit({ comments: state.comments.filter((c) => c.id !== id), clicked: left.length ? { ...state.clicked!, comments: left } : null })
}
export function closePopover(): void {
  if (!state.clicked) return
  const blank = state.clicked.comments.filter((id) => !state.comments.find((c) => c.id === id)?.text.trim())
  set({ clicked: null })
  if (state.mode === 'editing') blank.forEach(removeComment)
}

// Goals

export function setWordGoal(target: number): void {
  edit({ lastWordGoal: target })
  set({ goal: { type: 'words', target, start: state.words }, goalOpen: false })
  editor.focus()
}
export function setTimeGoal(minutes: number): void {
  set({ goal: { type: 'time', duration: minutes * 60000, startedAt: Date.now() }, goalOpen: false })
  editor.focus()
}

export function startSaving(): void {
  setInterval(() => void save(), 30000)
  window.addEventListener('blur', () => void save())
  window.noveltea.onCloseRequest(async () => window.noveltea.closeReady(await save()))
  window.noveltea.onOpenPath((path) => void openProject(path))
}
