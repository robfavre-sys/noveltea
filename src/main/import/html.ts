import { Parser } from 'htmlparser2'
import { BlockBuilder, type Block, type Style } from './blocks'

const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'footer', 'body', 'blockquote', 'li', 'ul', 'ol', 'tr', 'table', 'pre', 'dt', 'dd', 'figure', 'figcaption', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const SKIP = new Set(['script', 'style', 'head', 'title', 'template', 'noscript', 'svg', 'nav'])

type Frame = { name: string; style: Style; level: number; center: boolean; pre: boolean }

export function htmlBlocks(html: string): Block[] {
  const out = new BlockBuilder()
  const stack: Frame[] = [{ name: '', style: {}, level: 0, center: false, pre: false }]
  let skip = 0
  let last = ' '
  const begin = () => {
    out.start(stack.at(-1)!.level, stack.at(-1)!.center)
    last = ' '
  }
  const parser = new Parser({
    onopentag(name, attrs) {
      const top = stack.at(-1)!
      const css = (attrs.style ?? '').toLowerCase()
      if (SKIP.has(name)) skip++
      const style = { ...top.style }
      if (name === 'b' || name === 'strong' || /font-weight:\s*(bold|[6-9]00)/.test(css)) style.bold = true
      else if (/font-weight:\s*(normal|400)/.test(css)) style.bold = false
      if (name === 'i' || name === 'em' || name === 'cite' || /font-style:\s*(italic|oblique)/.test(css)) style.italic = true
      else if (/font-style:\s*normal/.test(css)) style.italic = false
      if (name === 'u' || name === 'ins' || /text-decoration[^;]*underline/.test(css)) style.underline = true
      const heading = /^h([1-6])$/.exec(name)
      const center = name === 'center' || attrs.align === 'center' || /\bcent(er|re)(ed)?\b/i.test(attrs.class ?? '') || /text-align:\s*center/.test(css) || (top.center && !/text-align:/.test(css))
      stack.push({ name, style, center, level: heading ? +heading[1] : top.level, pre: top.pre || name === 'pre' })
      if (skip) return
      if (/(page-)?break-before:\s*(always|page)/.test(css)) out.pageBreak()
      if (BLOCK.has(name)) begin()
      else if (name === 'br') begin()
      else if (name === 'hr') {
        begin()
        out.text('#')
        begin()
      }
    },
    ontext(text) {
      if (skip) return
      const top = stack.at(-1)!
      if (top.pre) {
        text.split(/\r?\n/).forEach((line, i) => {
          if (i) begin()
          out.text(line, top.style)
        })
        return
      }
      let t = text.replace(/[ \t\r\n\f]+/g, ' ')
      if (last === ' ') t = t.trimStart()
      if (!t) return
      last = t.at(-1)!
      out.text(t, top.style)
    },
    onclosetag(name) {
      stack.pop()
      if (SKIP.has(name)) skip--
      else if (!skip && BLOCK.has(name)) begin()
    }
  }, { decodeEntities: true, lowerCaseTags: true })
  parser.write(html)
  parser.end()
  // Nested block tags open paragraphs that never receive text.
  return out.done().filter((b) => b.type === 'pagebreak' || b.runs.length)
}
