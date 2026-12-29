import { describe, expect, it } from 'vitest'
import { breakLines, layoutChapter, CHARS, LINES, TITLE_LINES } from '../../src/shared/layout'
import { countWords } from '../../src/shared/words'
import { buildManuscript, chapterHeadings } from '../../src/shared/manuscript'
import { timeProgress, wordProgress, formatRemaining } from '../../src/shared/goal'
import { newProject, type ChapterJSON, type Project } from '../../src/shared/types'

const lines = (t: string, indent = 5) => {
  const s = breakLines(t, indent)
  return s.map((a, i) => t.slice(a, s[i + 1] ?? t.length))
}

describe('breakLines', () => {
  it('gives an empty paragraph one line', () => expect(breakLines('')).toEqual([0]))
  it('indents the first line and never exceeds the measure', () => {
    const t = 'lorem ipsum dolor sit amet '.repeat(30).trim()
    const l = lines(t)
    expect(l.join('')).toBe(t)
    expect(l[0].trimEnd().length).toBeLessThanOrEqual(CHARS - 5)
    l.slice(1).forEach((x) => expect(x.trimEnd().length).toBeLessThanOrEqual(CHARS))
    expect(l.length).toBeGreaterThan(5)
  })
  it('fits exactly full lines', () => {
    expect(lines('a'.repeat(60))).toHaveLength(1)
    expect(lines('a'.repeat(61))).toHaveLength(2)
  })
  it('lets trailing spaces hang', () => expect(lines('a'.repeat(60) + '   ')).toHaveLength(1))
  it('splits words longer than a line without losing text', () => {
    const t = 'x'.repeat(200)
    expect(lines(t).join('')).toBe(t)
    expect(lines(t).every((x) => x.length <= CHARS)).toBe(true)
  })
  it('never splits a surrogate pair', () => {
    const t = 'a' + '\u{1F600}'.repeat(80)
    lines(t).forEach((x) => expect(x.isWellFormed()).toBe(true))
  })
  it('breaks after hyphens and dashes', () => {
    const l = lines('a'.repeat(55) + '-' + 'b'.repeat(20))
    expect(l[0]).toBe('a'.repeat(55) + '-')
  })
})

describe('layoutChapter', () => {
  it('counts an empty chapter as one page', () => expect(layoutChapter(['']).pages).toBe(1))
  it('leaves room for the title on the first page', () => {
    const n = LINES - TITLE_LINES
    expect(layoutChapter(Array(n).fill('x')).pages).toBe(1)
    const l = layoutChapter(Array(n + 1).fill('x'))
    expect(l.pages).toBe(2)
    expect(l.breaks).toEqual([{ para: n, offset: 0 }])
  })
  it('breaks inside a paragraph', () => {
    const t = 'word '.repeat(2000).trim()
    const l = layoutChapter([t])
    expect(l.breaks[0].offset).toBe(l.lines[0][LINES - TITLE_LINES])
    expect(l.breaks[1].offset).toBe(l.lines[0][2 * LINES - TITLE_LINES])
    expect(l.pages).toBe(l.breaks.length + 1)
  })
  it('holds roughly 250 to 300 words of prose per page', () => {
    const w = 'The morning light came slowly over the harbor and nobody in the town was awake to see it. '
    const paras = Array(300).fill(w.repeat(4).trim())
    const words = paras.reduce((n, p) => n + countWords(p), 0)
    const perPage = words / layoutChapter(paras).pages
    expect(perPage).toBeGreaterThan(230)
    expect(perPage).toBeLessThan(310)
  })
})

describe('countWords', () => {
  it.each([['', 0], ['   ', 0], ['one', 1], ["don't stop", 2], ['a \u2014 b', 2], ['well-known fact', 2], ['* * *', 0], ['one\u00a0two', 2]])(
    '%j is %i', (t, n) => expect(countWords(t as string)).toBe(n))
})

const ch = (title: string, paras: string[], kind: ChapterJSON['attrs']['kind'] = 'chapter'): ChapterJSON => ({
  type: 'chapter', attrs: { id: title + kind, kind, title, notes: 'SECRET' },
  content: paras.map((p) => ({ type: 'paragraph', attrs: { align: 'left' }, content: p ? [{ type: 'text', text: p, marks: [{ type: 'bold' }, { type: 'comment', attrs: { id: 'c' } }] }] : undefined }))
})
const project = (): Project => {
  const p = newProject()
  p.settings.titles = 'named'
  p.notes = 'SECRET'
  p.comments = [{ id: 'c', text: 'SECRET', created: 0 }]
  p.doc = { type: 'doc', content: [ch('', ['before now'], 'prologue'), ch('Storm', ['one two three', 'four five']), ch('', ['six']), ch('', ['after'], 'epilogue')] }
  return p
}

describe('manuscript', () => {
  it('names and numbers chapters', () => {
    const p = project()
    expect(chapterHeadings(p.doc, 'named')).toEqual(['Prologue', 'Storm', 'Chapter 2', 'Epilogue'])
    expect(chapterHeadings(p.doc, 'numbered')).toEqual(['Prologue', 'Chapter 1', 'Chapter 2', 'Epilogue'])
  })
  it('never contains notes or comments', () => {
    const s = JSON.stringify(buildManuscript('T', project(), { unit: 'all', count: 0 }))
    expect(s).not.toContain('SECRET')
    expect(s).not.toContain('comment')
  })
  it('takes the first chapters with the prologue as extra', () => {
    const m = buildManuscript('T', project(), { unit: 'chapters', count: 1 })
    expect(m.chapters.map((c) => c.heading)).toEqual(['Prologue', 'Storm'])
  })
  it('takes the first words exactly', () => {
    const m = buildManuscript('T', project(), { unit: 'words', count: 4 })
    expect(m.chapters.map((c) => c.paragraphs.map((p) => p.runs.map((r) => r.text).join('')))).toEqual([['before now'], ['one two']])
  })
  it('takes the first pages, ending where the page ends', () => {
    const p = project()
    p.doc.content = [ch('A', ['word '.repeat(2000).trim()]), ch('B', ['x'])]
    const m = buildManuscript('T', p, { unit: 'pages', count: 2 })
    expect(m.chapters).toHaveLength(1)
    expect(layoutChapter(m.chapters[0].paragraphs.map((q) => q.runs.map((r) => r.text).join(''))).pages).toBe(2)
  })
})

describe('goals', () => {
  it('counts net words and clamps', () => {
    expect(wordProgress(100, 350, 500)).toBe(0.5)
    expect(wordProgress(100, 50, 500)).toBe(0)
    expect(wordProgress(100, 900, 500)).toBe(1)
  })
  it('tracks elapsed time', () => {
    expect(timeProgress(1000, 60000, 31000)).toBe(0.5)
    expect(formatRemaining(3_661_000)).toBe('1:01:01')
    expect(formatRemaining(59_000)).toBe('0:59')
  })
})
