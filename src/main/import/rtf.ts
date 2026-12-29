import { BlockBuilder, type Block, type Style } from './blocks'

const SKIP = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf', 'footnote', 'annotation', 'object', 'themedata', 'listtable', 'listoverridetable', 'fldinst', 'xmlnstbl', 'generator', 'pntext', 'nonshppict'])
const SYMBOLS: Record<string, string> = { emdash: '\u2014', endash: '\u2013', lquote: '\u2018', rquote: '\u2019', ldblquote: '\u201c', rdblquote: '\u201d', bullet: '\u2022', tab: '\t', emspace: ' ', enspace: ' ', '~': '\u00a0', _: '-' }

type State = Style & { skip: boolean; uc: number }

export function rtfBlocks(data: Uint8Array): Block[] {
  const src = Buffer.from(data).toString('latin1')
  const codepage = /\\ansicpg(\d+)/.exec(src)?.[1] ?? '1252'
  let decoder: TextDecoder
  try {
    decoder = new TextDecoder(`windows-${codepage}`)
  } catch {
    decoder = new TextDecoder('windows-1252')
  }
  const out = new BlockBuilder()
  const stack: State[] = []
  let s: State = { skip: false, uc: 1 }
  let level = 0
  let center = false
  let pending = 0 // fallback characters to ignore after \u
  let bytes: number[] = []
  let started = false

  const put = (text: string) => {
    if (s.skip) return
    if (!started) out.start(level, center)
    started = true
    out.text(text, s)
  }
  const flush = () => {
    if (bytes.length) {
      const text = decoder.decode(Uint8Array.from(bytes))
      bytes = []
      put(text)
    }
  }
  const paragraph = () => {
    if (s.skip) return
    if (!started) out.start(level, center)
    out.end()
    started = false
  }

  const token = /\\([a-z]+)(-?\d+)? ?|\\'([0-9a-f]{2})|\\([^a-z])|([{}])|([\r\n]+)|([^\\{}\r\n]+)/gi
  for (let m = token.exec(src); m; m = token.exec(src)) {
    const [, word, num, hex, symbol, brace, , text] = m
    if (hex) {
      if (pending) pending--
      else bytes.push(parseInt(hex, 16))
      continue
    }
    if (text !== undefined) {
      const rest = text.slice(pending)
      pending = Math.max(0, pending - text.length)
      if (rest) {
        flush()
        put(decoder.decode(Buffer.from(rest, 'latin1')))
      }
      continue
    }
    flush()
    if (brace === '{') stack.push({ ...s })
    else if (brace === '}') {
      s = stack.pop() ?? s
      pending = 0
    } else if (symbol !== undefined) {
      if (symbol === '*') s.skip = true
      else if (symbol === '\n' || symbol === '\r') paragraph()
      else if (pending) pending--
      else if ('\\{}'.includes(symbol)) put(symbol)
      else if (SYMBOLS[symbol]) put(SYMBOLS[symbol])
    } else if (word) {
      const on = num !== '0'
      if (SKIP.has(word)) s.skip = true
      else if (word === 'bin') token.lastIndex += Math.max(0, Number(num ?? 0))
      else if (word === 'b') s.bold = on
      else if (word === 'i') s.italic = on
      else if (word === 'ul') s.underline = on
      else if (word === 'ulnone') s.underline = false
      else if (word === 'plain') s.bold = s.italic = s.underline = false
      else if (word === 'uc') s.uc = Number(num ?? 1)
      else if (word === 'u') {
        put(String.fromCharCode((Number(num) + 65536) % 65536))
        pending = s.uc
      } else if (s.skip) continue
      else if (word === 'pard') {
        level = 0
        center = false
      } else if (word === 'qc') center = true
      else if (word === 'ql' || word === 'qj' || word === 'qr') center = false
      else if (word === 'outlinelevel') level = Math.min(6, Number(num) + 1)
      else if (word === 'par' || word === 'line' || word === 'sect') paragraph()
      else if (word === 'page' || word === 'pagebb') {
        out.pageBreak()
      } else if (SYMBOLS[word]) put(SYMBOLS[word])
    }
  }
  flush()
  return out.done()
}
