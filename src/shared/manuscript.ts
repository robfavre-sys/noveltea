import { layoutChapter } from './layout'
import { countWords, endOfWord } from './words'
import type { DocJSON, ExportRange, FontChoice, ParagraphJSON, Project, TitleChoice } from './types'

/** Everything an exporter can see. Notes and comments have no place here, so they cannot leak. */
export type Run = { text: string; bold?: true; italic?: true; underline?: true }
export type ManuscriptParagraph = { runs: Run[]; center: boolean }
export type ManuscriptChapter = { heading: string; paragraphs: ManuscriptParagraph[] }
export type Manuscript = { title: string; font: FontChoice; chapters: ManuscriptChapter[] }

export const FONT_NAMES: Record<FontChoice, string> = { times: 'Times New Roman', arial: 'Arial', courier: 'Courier New' }

export function headingFor(kind: string, title: string, number: number, titles: TitleChoice): string {
  if (kind === 'prologue') return 'Prologue'
  if (kind === 'epilogue') return 'Epilogue'
  return (titles === 'named' && title.trim()) || `Chapter ${number}`
}

export function chapterHeadings(doc: DocJSON, titles: TitleChoice): string[] {
  let n = 0
  return doc.content.map((c) => headingFor(c.attrs.kind, c.attrs.title, c.attrs.kind === 'chapter' ? ++n : n, titles))
}

export const paragraphText = (p: ParagraphJSON): string => (p.content ?? []).map((t) => t.text).join('')

export const docWords = (doc: DocJSON): number =>
  doc.content.reduce((n, c) => n + c.content.reduce((m, p) => m + countWords(paragraphText(p)), 0), 0)

export function sliceRuns(runs: Run[], from: number, to: number): Run[] {
  const out: Run[] = []
  let at = 0
  for (const r of runs) {
    const text = r.text.slice(Math.max(0, from - at), Math.max(0, to - at))
    if (text) out.push({ ...r, text })
    at += r.text.length
  }
  return out
}

function toParagraph(p: ParagraphJSON): ManuscriptParagraph {
  const runs = (p.content ?? []).map((t) => {
    const run: Run = { text: t.text }
    for (const m of t.marks ?? []) if (m.type === 'bold' || m.type === 'italic' || m.type === 'underline') run[m.type] = true
    return run
  })
  return { runs, center: p.attrs?.align === 'center' }
}

const cut = (ps: ManuscriptParagraph[], para: number, offset: number) => {
  const kept = ps.slice(0, para)
  const runs = sliceRuns(ps[para].runs, 0, offset)
  return runs.length ? [...kept, { ...ps[para], runs }] : kept
}

export function buildManuscript(title: string, project: Pick<Project, 'doc' | 'settings'>, range: ExportRange): Manuscript {
  const { doc, settings } = project
  const headings = chapterHeadings(doc, settings.titles)
  const all = doc.content.map((c, i) => ({ heading: headings[i], kind: c.attrs.kind, paragraphs: c.content.map(toParagraph) }))
  const chapters: ManuscriptChapter[] = []
  let left = range.unit === 'all' ? Infinity : range.count
  for (const { heading, kind, paragraphs } of all) {
    if (range.unit === 'chapters') {
      if (kind !== 'prologue' && left-- <= 0) break
      chapters.push({ heading, paragraphs })
      continue
    }
    if (left <= 0) break
    const texts = paragraphs.map((p) => p.runs.map((r) => r.text).join(''))
    if (range.unit === 'pages') {
      const layout = layoutChapter(texts)
      const stop = layout.breaks[left - 1]
      chapters.push({ heading, paragraphs: stop ? cut(paragraphs, stop.para, stop.offset) : paragraphs })
      left -= layout.pages
    } else if (range.unit === 'words') {
      let kept = paragraphs
      for (let i = 0; i < texts.length; i++) {
        const n = countWords(texts[i])
        if (n >= left) {
          kept = cut(paragraphs, i, endOfWord(texts[i], left)!)
          left = 0
          break
        }
        left -= n
      }
      chapters.push({ heading, paragraphs: kept })
    } else chapters.push({ heading, paragraphs })
  }
  return { title, font: settings.font, chapters }
}
