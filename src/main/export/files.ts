import { AlignmentType, Document, Header, HeadingLevel, LineRuleType, Packer, PageNumber, Paragraph, TextRun } from 'docx'
import JSZip from 'jszip'
import { randomUUID } from 'node:crypto'
import { FONT_NAMES, type Manuscript, type Run } from '../../shared/manuscript'
import { BOOK_CSS, chapterHtml, esc } from './html'

export const toText = (m: Manuscript) =>
  m.chapters.map((c) => [c.heading, '', ...c.paragraphs.map((p) => p.runs.map((r) => r.text).join(''))].join('\r\n')).join('\r\n\r\n\r\n') + '\r\n'

export function toDocx(m: Manuscript): Promise<Buffer> {
  const spacing = { line: 480, lineRule: LineRuleType.AUTO, before: 0, after: 0 }
  const run = (r: Run) => new TextRun({ text: r.text, bold: r.bold, italics: r.italic, underline: r.underline ? {} : undefined })
  const children = m.chapters.flatMap((c, i) => [
    new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, pageBreakBefore: i > 0, spacing: { ...spacing, before: 480, after: 480 }, children: [new TextRun(c.heading)] }),
    ...c.paragraphs.map((p) => new Paragraph({ children: p.runs.map(run), spacing, ...(p.center ? { alignment: AlignmentType.CENTER } : { indent: { firstLine: 720 } }) }))
  ])
  const font = FONT_NAMES[m.font]
  return Packer.toBuffer(new Document({
    title: m.title, creator: '',
    styles: { default: { document: { run: { font, size: 24 } }, heading1: { run: { font, size: 24, color: '000000' } } } },
    sections: [{
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [PageNumber.CURRENT] })] })] }) },
      children
    }]
  }))
}

const rtfText = (s: string) =>
  Array.from({ length: s.length }, (_, i) => {
    const c = s.charCodeAt(i)
    if (c === 9) return '\\tab '
    if (c < 32) return ''
    if (c < 128) return '\\{}'.includes(s[i]) ? '\\' + s[i] : s[i]
    return `\\u${c > 32767 ? c - 65536 : c}?`
  }).join('')

/** Rich text, which Word opens natively from a .doc file. */
export function toRtf(m: Manuscript): string {
  const run = (r: Run) => `{${r.bold ? '\\b' : ''}${r.italic ? '\\i' : ''}${r.underline ? '\\ul' : ''} ${rtfText(r.text)}}`
  const body = m.chapters.map((c, i) =>
    `${i ? '\\page\n' : ''}\\pard\\qc\\outlinelevel0\\sb480\\sa480\\sl480\\slmult1 ${rtfText(c.heading)}\\par\n` +
    c.paragraphs.map((p) => `\\pard${p.center ? '\\qc' : '\\fi720'}\\sl480\\slmult1 ${p.runs.map(run).join('')}\\par`).join('\n')).join('\n')
  return `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0 ${FONT_NAMES[m.font]};}}{\\info{\\title ${rtfText(m.title)}}}\n\\paperw12240\\paperh15840\\margl1440\\margr1440\\margt1440\\margb1440{\\header\\pard\\qr\\f0\\fs24\\chpgn\\par}\n\\f0\\fs24\n${body}\n}`
}

export async function toEpub(m: Manuscript): Promise<Buffer> {
  const zip = new JSZip()
  const id = `urn:uuid:${randomUUID()}`
  const page = (title: string, body: string, extra = '') =>
    `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml"${extra} lang="en" xml:lang="en"><head><title>${esc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head><body>${body}</body></html>`
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
  zip.file('OEBPS/style.css', BOOK_CSS)
  m.chapters.forEach((c, i) => zip.file(`OEBPS/c${i + 1}.xhtml`, page(c.heading, chapterHtml(c))))
  zip.file('OEBPS/nav.xhtml', page('Contents', `<nav epub:type="toc"><h1>Contents</h1><ol>${m.chapters.map((c, i) => `<li><a href="c${i + 1}.xhtml">${esc(c.heading)}</a></li>`).join('')}</ol></nav>`, ' xmlns:epub="http://www.idpf.org/2007/ops"'))
  zip.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="utf-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${esc(m.title)}</text></docTitle><navMap>${m.chapters.map((c, i) => `<navPoint id="n${i + 1}" playOrder="${i + 1}"><navLabel><text>${esc(c.heading)}</text></navLabel><content src="c${i + 1}.xhtml"/></navPoint>`).join('')}</navMap></ncx>`)
  zip.file('OEBPS/book.opf', `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${id}</dc:identifier><dc:title>${esc(m.title)}</dc:title><dc:language>en</dc:language><meta property="dcterms:modified">${new Date().toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${m.chapters.map((_, i) => `<item id="c${i + 1}" href="c${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx">${m.chapters.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine></package>`)
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', mimeType: 'application/epub+zip' })
}
