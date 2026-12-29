import { DOMParser, type Element, type Node } from '@xmldom/xmldom'
import JSZip from 'jszip'
import mammoth from 'mammoth'
import { posix } from 'node:path'
import { BlockBuilder, type Block, type Style } from './blocks'
import { htmlBlocks } from './html'

const xml = (s: string) => new DOMParser({ onError: () => {} }).parseFromString(s, 'text/xml')
const children = (n: Node) => Array.from({ length: n.childNodes.length }, (_, i) => n.childNodes[i])
const isElement = (n: Node): n is Element => n.nodeType === 1
const byName = (n: { getElementsByTagName(s: string): ArrayLike<Element> }, name: string) => Array.from(n.getElementsByTagName(name))

type DocxNode = {
  type: string; children?: DocxNode[]; value?: string; styleName?: string | null; styleId?: string | null; alignment?: string | null
  isBold?: boolean; isItalic?: boolean; isUnderline?: boolean; breakType?: string
}

export async function docxBlocks(data: Buffer): Promise<Block[]> {
  const out = new BlockBuilder()
  const walk = (n: DocxNode, style: Style) => {
    switch (n.type) {
      case 'paragraph': {
        const heading = /^heading\s*([1-6])/i.exec(n.styleName ?? n.styleId ?? '')
        out.start(heading ? +heading[1] : 0, n.alignment === 'center')
        n.children?.forEach((c) => walk(c, {}))
        out.end()
        return
      }
      case 'run':
        style = { bold: n.isBold, italic: n.isItalic || /emphasis/i.test(n.styleName ?? ''), underline: n.isUnderline }
        break
      case 'text':
        return out.text(n.value ?? '', style)
      case 'tab':
        return out.text('\t', style)
      case 'break':
        return n.breakType === 'line' ? out.line() : out.pageBreak()
      case 'noteReference':
      case 'commentReference':
      case 'image':
        return
    }
    n.children?.forEach((c) => walk(c, style))
  }
  let found: DocxNode | undefined
  await mammoth.convertToHtml({ buffer: data }, { transformDocument: (d: DocxNode) => (found = d) } as object)
  if (!found) throw new Error('The document is empty or damaged.')
  walk({ type: 'body', children: found.children }, {})
  return out.done()
}

export async function odtBlocks(data: Buffer): Promise<Block[]> {
  const zip = await JSZip.loadAsync(data)
  const content = await zip.file('content.xml')?.async('string')
  if (!content) throw new Error('The document is damaged.')
  const styles = new Map<string, Style & { center?: boolean; breakBefore?: boolean; parent?: string }>()
  for (const source of [await zip.file('styles.xml')?.async('string'), content])
    if (source)
      for (const el of byName(xml(source), 'style:style')) {
        const text = byName(el, 'style:text-properties')[0]
        const para = byName(el, 'style:paragraph-properties')[0]
        const underline = text?.getAttribute('style:text-underline-style')
        const weight = text?.getAttribute('fo:font-weight')
        const slant = text?.getAttribute('fo:font-style')
        styles.set(el.getAttribute('style:name') ?? '', {
          ...(weight && { bold: weight === 'bold' }), ...(slant && { italic: slant !== 'normal' }), ...(underline && { underline: underline !== 'none' }),
          center: para?.getAttribute('fo:text-align') === 'center', breakBefore: para?.getAttribute('fo:break-before') === 'page',
          parent: el.getAttribute('style:parent-style-name') ?? undefined
        })
      }
  const out = new BlockBuilder()
  const inline = (n: Node, style: Style): void => {
    for (const c of children(n)) {
      if (c.nodeType === 3) out.text((c.nodeValue ?? '').replace(/\s+/g, ' '), style)
      if (!isElement(c)) continue
      if (c.tagName === 'text:s') out.text(' '.repeat(Number(c.getAttribute('text:c') || 1)), style)
      else if (c.tagName === 'text:tab') out.text('\t', style)
      else if (c.tagName === 'text:line-break') out.line()
      else if (c.tagName === 'text:span') {
        const { bold, italic, underline } = { ...style, ...styles.get(c.getAttribute('text:style-name') ?? '') }
        inline(c, { bold, italic, underline })
      } else if (!/^(text:note|office:annotation|draw:)/.test(c.tagName)) inline(c, style)
    }
  }
  const block = (n: Node): void => {
    for (const c of children(n)) {
      if (!isElement(c) || c.tagName === 'text:tracked-changes' || c.tagName === 'text:table-of-content') continue
      if (c.tagName !== 'text:p' && c.tagName !== 'text:h') {
        block(c)
        continue
      }
      const style = styles.get(c.getAttribute('text:style-name') ?? '')
      if (style?.breakBefore) out.pageBreak()
      const heading = c.tagName === 'text:h' ? Math.min(6, Number(c.getAttribute('text:outline-level') || 1)) : 0
      out.start(heading, !!style?.center)
      inline(c, heading ? {} : { bold: style?.bold, italic: style?.italic, underline: style?.underline })
      out.end()
    }
  }
  const body = byName(xml(content), 'office:text')[0]
  if (!body) throw new Error('The document has no text.')
  block(body)
  return out.done()
}

export async function epubBlocks(data: Buffer): Promise<Block[]> {
  const zip = await JSZip.loadAsync(data)
  const read = async (path: string) => zip.file(path)?.async('string')
  if (zip.file('META-INF/encryption.xml') && zip.file('META-INF/rights.xml')) throw new Error('The ebook is copy protected.')
  const container = await read('META-INF/container.xml')
  const opfPath = container && byName(xml(container), 'rootfile')[0]?.getAttribute('full-path')
  const opfText = opfPath && (await read(opfPath))
  if (!opfPath || !opfText) throw new Error('The ebook is damaged.')
  const opf = xml(opfText)
  const items = new Map(byName(opf, 'item').map((i) => [i.getAttribute('id'), i]))
  const out: Block[] = []
  for (const ref of byName(opf, 'itemref')) {
    const item = items.get(ref.getAttribute('idref'))
    const href = item?.getAttribute('href')
    if (!href || (item!.getAttribute('properties') ?? '').split(' ').includes('nav')) continue
    const page = await read(posix.join(posix.dirname(opfPath), decodeURIComponent(href)))
    if (page) out.push({ type: 'pagebreak' }, ...htmlBlocks(page.replace(/^<\?xml[^>]*\?>/, '')))
  }
  return out
}
