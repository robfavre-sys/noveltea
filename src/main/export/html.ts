import { INDENT, breakLines, paginate } from '../../shared/layout'
import { FONT_NAMES, sliceRuns, type Manuscript, type Run } from '../../shared/manuscript'

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const runsHtml = (runs: Run[]) =>
  runs.map((r) => {
    let s = esc(r.text)
    if (r.underline) s = `<u>${s}</u>`
    if (r.italic) s = `<i>${s}</i>`
    return r.bold ? `<b>${s}</b>` : s
  }).join('')

export const chapterHtml = (c: Manuscript['chapters'][number]) =>
  `<h1>${esc(c.heading)}</h1>\n` + c.paragraphs.map((p) => `<p${p.center ? ' class="center"' : ''}>${runsHtml(p.runs) || '&#160;'}</p>`).join('\n')

export const BOOK_CSS = 'p{margin:0;text-indent:2em}p.center{text-align:center;text-indent:0}h1{text-align:center;font-size:1.4em;margin:3em 0 2em;font-weight:normal}'

export const toHtml = (m: Manuscript) =>
  `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${esc(m.title)}</title>\n<style>body{max-width:38em;margin:2em auto;padding:0 1em;line-height:1.6;font-family:"${FONT_NAMES[m.font]}",serif}${BOOK_CSS}</style>\n</head>\n<body>\n` +
  m.chapters.map((c) => `<section>\n${chapterHtml(c)}\n</section>`).join('\n') + '\n</body>\n</html>\n'

/** US Letter pages carrying exactly the lines NovelTea shows on screen. */
export function toPrintHtml(m: Manuscript): string {
  let page = 0
  const pages: string[] = []
  for (const c of m.chapters) {
    const texts = c.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))
    const layout = paginate(texts.map((t) => breakLines(t)))
    const breaks = new Set(layout.breaks.map((b) => `${b.para}:${b.offset}`))
    let body = `<h1>${esc(c.heading)}</h1>`
    const close = () => pages.push(`<div class="page"><div class="number">${++page}</div>${body}</div>`)
    c.paragraphs.forEach((p, i) =>
      layout.lines[i].forEach((from, n, starts) => {
        if (breaks.has(`${i}:${from}`)) {
          close()
          body = ''
        }
        const style = p.center ? ' class="center"' : n === 0 ? ' class="first"' : ''
        body += `<div${style}>${runsHtml(sliceRuns(p.runs, from, starts[n + 1] ?? texts[i].length)) || ' '}</div>`
      }))
    close()
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(m.title)}</title><style>
@page{size:8.5in 11in;margin:0}*{box-sizing:border-box}body{margin:0;color:#000;background:#fff;font:12pt/24pt "${FONT_NAMES[m.font]}"}
.page{position:relative;width:8.5in;height:11in;padding:1in;break-after:page;overflow:hidden}.page:last-child{break-after:auto}
.page>div{height:24pt;white-space:pre}.page>.number{position:absolute;top:.4in;right:1in}.first{padding-left:${m.font === 'courier' ? `${INDENT}ch` : '.5in'}}.center{text-align:center}
h1{font:inherit;height:96pt;margin:0;padding-top:24pt;text-align:center}</style></head><body>${pages.join('')}</body></html>`
}
