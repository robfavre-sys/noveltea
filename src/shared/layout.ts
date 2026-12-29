/** The fixed manuscript page. Every font and size shows these same lines and pages. */
export const CHARS = 65
export const LINES = 25
export const INDENT = 5
export const TITLE_LINES = 4

const isSpace = (c: string) => c === ' ' || c === '\t' || c === '\n'
const breaksAfter = (c: string) => c === '-' || c === '\u2013' || c === '\u2014'

/** Start offset of each line. Spaces at the end of a line hang past the margin. */
export function breakLines(text: string, indent = INDENT): number[] {
  const starts = [0]
  let start = 0
  let room = CHARS - indent
  let i = 0
  while (i < text.length) {
    let end = i
    while (end < text.length && !isSpace(text[end])) {
      end++
      if (breaksAfter(text[end - 1]) && end < text.length && !breaksAfter(text[end])) break
    }
    if (end - start > room && i > start) {
      start = i
      starts.push(start)
      room = CHARS
    }
    while (end - start > room) {
      start += room
      const code = text.charCodeAt(start)
      if (code >= 0xdc00 && code <= 0xdfff) start--
      starts.push(start)
      room = CHARS
    }
    while (end < text.length && isSpace(text[end])) end++
    i = end
  }
  return starts
}

export type PageBreak = { para: number; offset: number }
export type ChapterLayout = { lines: number[][]; breaks: PageBreak[]; pages: number }

export function paginate(lines: number[][]): ChapterLayout {
  const breaks: PageBreak[] = []
  let used = TITLE_LINES
  lines.forEach((starts, para) => {
    for (const offset of starts) {
      if (used === LINES) {
        breaks.push({ para, offset })
        used = 0
      }
      used++
    }
  })
  return { lines, breaks, pages: breaks.length + 1 }
}

export const layoutChapter = (paragraphs: string[]): ChapterLayout => paginate(paragraphs.map((p) => breakLines(p)))
