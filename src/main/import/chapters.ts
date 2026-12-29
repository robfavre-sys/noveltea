import { newId, newProject, type ChapterJSON, type ChapterKind, type ParagraphJSON, type Project } from '../../shared/types'
import { blockText, type Block, type ImportRun, type TextBlock } from './blocks'

const NUMBER = String.raw`(?:\d{1,3}|[ivxlc]+|(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(?:thir|four|fif|six|seven|eigh|nine)teen|(?:twen|thir|for|fif|six|seven|eigh|nine)ty(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|(?:one )?hundred))`
const CHAPTER = new RegExp(String.raw`^chapter\s+${NUMBER}(?:\s*[:.\u2013\u2014-]\s*(\S.{0,80})?|\s*)$`, 'i')
const SPECIAL = /^(prologue|epilogue)\s*[:.]?$/i
const BARE_NUMBER = new RegExp(`^${NUMBER}\\.?$`, 'i')

const isChapterLine = (t: string) => CHAPTER.test(t) || SPECIAL.test(t)
const textOf = (b: TextBlock) => blockText(b).replace(/\s+/g, ' ').trim()

type Draft = { title: string; heading: TextBlock | null; body: TextBlock[] }

/** Decides which blocks begin a chapter: headings first, then chapter lines, then page breaks. */
function split(blocks: Block[]): Draft[] {
  const texts = blocks.filter((b): b is TextBlock => b.type === 'text' && !!textOf(b))
  const headings = texts.filter((b) => b.level > 0)
  const count = (level: number) => headings.filter((h) => h.level === level).length
  const named = headings.find((h) => isChapterLine(textOf(h)))
  const levels = [...new Set(headings.map((h) => h.level))].sort()
  const level = named?.level ?? levels.find((l) => count(l) > 1) ?? levels.at(-1)
  const lines = texts.filter((b) => isChapterLine(textOf(b)))

  let starts: (b: TextBlock, afterBreak: boolean) => boolean
  let breaksCount = false
  if (level) starts = (b) => b.level === level || (b.level > 0 && SPECIAL.test(textOf(b)))
  else if (lines.length) starts = (b) => isChapterLine(textOf(b))
  else {
    breaksCount = true
    starts = (b, afterBreak) => afterBreak && BARE_NUMBER.test(textOf(b))
  }

  const drafts: Draft[] = [{ title: '', heading: null, body: [] }]
  let afterBreak = true
  for (const b of blocks) {
    if (b.type === 'pagebreak') {
      afterBreak = true
      continue
    }
    const text = textOf(b)
    if (text && starts(b, afterBreak)) drafts.push({ title: text, heading: b, body: [] })
    else {
      if (breaksCount && afterBreak && text && drafts.at(-1)!.body.some(textOf)) drafts.push({ title: '', heading: null, body: [] })
      drafts.at(-1)!.body.push(b)
    }
    if (text) afterBreak = false
  }
  return foldContents(drafts)
}

/**
 * Chapter lines listed one after another that all appear again later are a contents page, so they stay as text.
 * The last entry may carry other front matter, such as a dedication.
 */
function foldContents(drafts: Draft[]): Draft[] {
  const key = (d: Draft) => d.title.toLowerCase()
  const out: Draft[] = []
  for (let i = 0; i < drafts.length; ) {
    let end = i
    while (drafts[end]?.heading && !drafts[end].body.some(textOf)) end++
    if (end > i && end < drafts.length) end++
    const later = new Set(drafts.slice(end).map(key))
    const run = drafts.slice(i, end)
    if (run.length >= 3 && run.every((d) => later.has(key(d)))) {
      if (!out.length) out.push({ title: '', heading: null, body: [] })
      out.at(-1)!.body.push(...run.flatMap((d) => [d.heading!, ...d.body]))
      i = end
    } else out.push(drafts[i++])
  }
  return out
}

function tidyRuns(runs: ImportRun[]): ImportRun[] {
  const out: ImportRun[] = []
  for (const r of runs) {
    const text = r.text.replace(/[\t\r\n\u2028\u2029]+/g, ' ').replace(/\u00ad|\ufeff/g, '')
    const last = out.at(-1)
    if (last && !last.bold === !r.bold && !last.italic === !r.italic && !last.underline === !r.underline) last.text += text
    else out.push({ ...r, text })
  }
  while (out.length && !(out[0].text = out[0].text.trimStart())) out.shift()
  while (out.length && !(out.at(-1)!.text = out.at(-1)!.text.trimEnd())) out.pop()
  return out.filter((r) => r.text)
}

function toParagraphs(body: TextBlock[]): ParagraphJSON[] {
  const all = body.map((b): ParagraphJSON => {
    const content = tidyRuns(b.runs).map(({ text, ...style }) => {
      const marks = (['bold', 'italic', 'underline'] as const).filter((m) => style[m]).map((type) => ({ type }))
      return { type: 'text' as const, text, ...(marks.length && { marks }) }
    })
    return { type: 'paragraph', attrs: { align: b.center && content.length ? 'center' : 'left' }, ...(content.length && { content }) }
  })
  const blank = all.filter((p) => !p.content).length
  // Blank lines between every paragraph are spacing; occasional ones are scene breaks.
  let kept = blank > all.length * 0.35 ? all.filter((p, i) => p.content || (i > 0 && !all[i - 1].content)) : all
  const first = kept.findIndex((p) => p.content)
  const last = kept.findLastIndex((p) => p.content)
  kept = first < 0 ? [] : kept.slice(first, last + 1)
  return kept.length ? kept : [{ type: 'paragraph', attrs: { align: 'left' } }]
}

export function toProject(blocks: Block[]): Project {
  let drafts = split(blocks)
  const front = !drafts[0].heading
  if (drafts.length > 1 && front && !drafts[0].body.some(textOf)) drafts = drafts.slice(1)
  const hasFront = drafts.length > 1 && !drafts[0].heading && !!drafts[1].heading

  const chapters = drafts.map((d, i): ChapterJSON => {
    let title = d.title
    let kind: ChapterKind = 'chapter'
    const special = SPECIAL.exec(title)?.[1].toLowerCase()
    if (special === 'prologue' && i === 0 && drafts.length > 1) kind = 'prologue'
    else if (special === 'epilogue' && i === drafts.length - 1 && i > 0) kind = 'epilogue'
    const line = CHAPTER.exec(title)
    if (line) title = line[1]?.trim() ?? ''
    if (kind !== 'chapter' || BARE_NUMBER.test(title)) title = ''
    if (i === 0 && hasFront) title = 'Front matter'
    return { type: 'chapter', attrs: { id: newId(), kind, title, notes: '' }, content: toParagraphs(d.body) }
  })
  if (!chapters.some((c) => c.attrs.kind === 'chapter')) chapters.forEach((c) => (c.attrs.kind = 'chapter'))

  const project = newProject()
  project.doc = { type: 'doc', content: chapters }
  project.settings.titles = chapters.some((c) => c.attrs.title) ? 'named' : 'numbered'
  return project
}
