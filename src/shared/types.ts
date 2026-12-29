export type ChapterKind = 'chapter' | 'prologue' | 'epilogue'
export type MarkJSON = { type: string; attrs?: Record<string, unknown> }
export type TextJSON = { type: 'text'; text: string; marks?: MarkJSON[] }
export type ParagraphJSON = { type: 'paragraph'; attrs?: { align?: string }; content?: TextJSON[] }
export type ChapterJSON = {
  type: 'chapter'
  attrs: { id: string; kind: ChapterKind; title: string; notes: string }
  content: ParagraphJSON[]
}
export type DocJSON = { type: 'doc'; content: ChapterJSON[] }

export type Mode = 'writing' | 'editing'
export type FontChoice = 'times' | 'arial' | 'courier'
export type SizeChoice = 'standard' | 'large' | 'xlarge'
export type TitleChoice = 'named' | 'numbered'
export type Theme = 'standard' | 'dark' | 'reduced'

export type Comment = { id: string; text: string; created: number }
export type ProjectSettings = { font: FontChoice; size: SizeChoice; titles: TitleChoice }

export const FORMAT = 1
export type Project = {
  format: number
  doc: DocJSON
  comments: Comment[]
  notes: string
  settings: ProjectSettings
  mode: Mode
  ignoredWords: string[]
  lastWordGoal: number | null
  setAside: { prologue?: ChapterJSON; epilogue?: ChapterJSON }
}

export type VersionInfo = { id: string; created: number; words: number }
export type OpenedProject = { name: string; path: string; project: Project; versions: VersionInfo[]; message?: string }
export type SaveResult = { ok: true } | { ok: false; error: string }

export type RangeUnit = 'all' | 'words' | 'pages' | 'chapters'
export type ExportRange = { unit: RangeUnit; count: number }
export type ExportFormat = 'docx' | 'doc' | 'pdf' | 'html' | 'txt' | 'epub'

export const newId = (): string => globalThis.crypto.randomUUID()

export const newChapter = (kind: ChapterKind = 'chapter', title = ''): ChapterJSON => ({
  type: 'chapter',
  attrs: { id: newId(), kind, title, notes: '' },
  content: [{ type: 'paragraph', attrs: { align: 'left' } }]
})

export const newProject = (): Project => ({
  format: FORMAT,
  doc: { type: 'doc', content: [newChapter()] },
  comments: [],
  notes: '',
  settings: { font: 'times', size: 'standard', titles: 'numbered' },
  mode: 'writing',
  ignoredWords: [],
  lastWordGoal: null,
  setAside: {}
})
