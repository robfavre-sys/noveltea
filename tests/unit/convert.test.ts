import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { toDocx, toEpub, toRtf, toText } from '../../src/main/export/files'
import { toHtml, toPrintHtml } from '../../src/main/export/html'
import { importFile } from '../../src/main/import'
import { layoutChapter } from '../../src/shared/layout'
import { buildManuscript, paragraphText } from '../../src/shared/manuscript'
import type { ChapterJSON, Project } from '../../src/shared/types'

let dir: string
beforeAll(async () => { dir = await mkdtemp(join(tmpdir(), 'noveltea-')) })
afterAll(() => rm(dir, { recursive: true, force: true }))
let n = 0
async function load(name: string, data: string | Buffer) {
  const path = join(dir, `${++n}-${name}`)
  await writeFile(path, data)
  return (await importFile(path)).project
}
const shape = (p: Project) => p.doc.content.map((c) => [c.attrs.kind, c.attrs.title, ...c.content.map(paragraphText)])

const para = (text: string, marks: string[] = [], align = 'left') => ({ type: 'paragraph' as const, attrs: { align }, content: [{ type: 'text' as const, text, marks: marks.map((type) => ({ type, attrs: type === 'comment' ? { id: 'SECRETID' } : undefined })) }] })
const chapter = (title: string, kind: ChapterJSON['attrs']['kind'], content: ChapterJSON['content']): ChapterJSON => ({ type: 'chapter', attrs: { id: title, kind, title, notes: 'SECRETNOTE' }, content })
const book = (): Project => ({
  format: 1, notes: 'SECRETPAD', comments: [{ id: 'SECRETID', text: 'SECRETCOMMENT', created: 1 }], mode: 'writing', ignoredWords: ['SECRETWORD'], lastWordGoal: null, setAside: { epilogue: chapter('', 'epilogue', [para('SECRETASIDE')]) },
  settings: { font: 'times', size: 'standard', titles: 'named' },
  doc: { type: 'doc', content: [
    chapter('', 'prologue', [para('It began \u2014 \u201cquietly\u201d.')]),
    chapter('The Storm & <Sea>', 'chapter', [para('Bold words', ['bold', 'comment']), para('Slanted {words} \\ caf\u00e9 \u{1F600}', ['italic', 'underline']), para('#', [], 'center'), para('End.')]),
    chapter('Calm', 'chapter', [para('Last one.')])
  ] }
})
const manuscript = () => buildManuscript('My Book', book(), { unit: 'all', count: 0 })
const expected = [
  ['prologue', '', 'It began \u2014 \u201cquietly\u201d.'],
  ['chapter', 'The Storm & <Sea>', 'Bold words', 'Slanted {words} \\ caf\u00e9 \u{1F600}', '#', 'End.'],
  ['chapter', 'Calm', 'Last one.']
]

describe('export', () => {
  it('comes back intact through docx, doc, html and epub', async () => {
    const m = manuscript()
    for (const [name, data] of [['a.docx', await toDocx(m)], ['a.doc', toRtf(m)], ['a.html', toHtml(m)], ['a.epub', await toEpub(m)]] as const) {
      const p = await load(name, data)
      expect(shape(p), name).toEqual(expected)
      expect(p.doc.content[1].content[0].content![0].marks, name).toEqual([{ type: 'bold' }])
      expect(p.doc.content[1].content[1].content![0].marks, name).toEqual([{ type: 'italic' }, { type: 'underline' }])
      expect(p.doc.content[1].content[2].attrs, name).toEqual({ align: 'center' })
    }
  })
  it('never leaks notes, comments or set-aside text', async () => {
    const m = manuscript()
    const unzip = async (b: Buffer) => {
      const z = await JSZip.loadAsync(b)
      return (await Promise.all(Object.values(z.files).map((f) => f.async('string')))).join('')
    }
    for (const s of [toText(m), toHtml(m), toPrintHtml(m), toRtf(m), await unzip(await toDocx(m)), await unzip(await toEpub(m))]) {
      expect(s).toContain('Bold words')
      expect(s).not.toContain('SECRET')
    }
  })
  it('prints the same pages the layout counts', () => {
    const p = book()
    p.doc.content[2].content = Array(40).fill(para('word '.repeat(120).trim()))
    const total = p.doc.content.reduce((t, c) => t + layoutChapter(c.content.map(paragraphText)).pages, 0)
    expect(toPrintHtml(buildManuscript('B', p, { unit: 'all', count: 0 })).match(/class="page"/g)).toHaveLength(total)
  })
})

describe('import', () => {
  it('finds chapter lines in plain text', async () => {
    const p = await load('a.txt', 'Prologue\n\nOnce.\n\nChapter One\n\nHello there.\n\nSecond.\n\nCHAPTER 2: The Road\n\nBye.\n\nEpilogue\n\nAfter.')
    expect(shape(p)).toEqual([['prologue', '', 'Once.'], ['chapter', '', 'Hello there.', 'Second.'], ['chapter', 'The Road', 'Bye.'], ['epilogue', '', 'After.']])
    expect(p.settings.titles).toBe('named')
  })
  it('numbers chapters when none have names', async () => {
    expect((await load('a.txt', 'Chapter 1\nA\nChapter 2\nB')).settings.titles).toBe('numbered')
  })
  it('keeps text before the first chapter', async () => {
    expect(shape(await load('a.txt', 'A Novel\nby Someone\nChapter 1\nA\nChapter 2\nB'))[0]).toEqual(['chapter', 'Front matter', 'A Novel', 'by Someone'])
  })
  it('keeps a contents page as text', async () => {
    const s = shape(await load('a.txt', 'My Book\nChapter 1\nChapter 2\nChapter 3\nThanks\nChapter 1\nA\nChapter 2\nB\nChapter 3\nC'))
    expect(s.length).toBeLessThanOrEqual(5)
    expect(s.flat().join(' ')).toContain('Thanks')
    expect(s.at(-1)).toEqual(['chapter', '', 'C'])
  })
  it('does not mistake prose for chapter lines', async () => {
    expect(shape(await load('a.txt', 'Chapter one was the hardest to write.\nPrologue aside, he liked it.'))).toHaveLength(1)
  })
  it('uses page breaks when nothing else marks chapters', async () => {
    expect(shape(await load('a.txt', 'It began.\n\fIt went on.\n\f3\nIt ended.'))).toEqual([['chapter', '', 'It began.'], ['chapter', '', 'It went on.'], ['chapter', '', 'It ended.']])
  })
  it('keeps occasional blank lines as scene breaks', async () => {
    expect(shape(await load('a.txt', 'a\nb\nc\n\nd\ne\nf'))[0]).toEqual(['chapter', '', 'a', 'b', 'c', '', 'd', 'e', 'f'])
  })
  it('joins lines that were wrapped at a fixed width', async () => {
    const line = 'This is a line of text wrapped at a fixed column width by an old tool'
    const p = await load('a.txt', Array(4).fill([line, line, line].join('\n')).join('\n\n'))
    expect(p.doc.content[0].content).toHaveLength(4)
  })
  it('reads Windows-1252 and UTF-16 text', async () => {
    expect(shape(await load('a.txt', Buffer.from([0x93, 0x48, 0x69, 0x94])))[0][2]).toBe('\u201cHi\u201d')
    expect(shape(await load('a.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('H\u00e9', 'utf16le')])))[0][2]).toBe('H\u00e9')
  })
  it('reads markdown', async () => {
    const p = await load('a.md', '# My Book\n\n## Arrival\n\nShe *ran* **fast**.\n\n---\n\nLater.\n\n## Exit\n\nDone.')
    expect(shape(p)).toEqual([['chapter', 'Front matter', 'My Book'], ['chapter', 'Arrival', 'She ran fast.', '#', 'Later.'], ['chapter', 'Exit', 'Done.']])
    expect(p.doc.content[1].content[0].content![1].marks).toEqual([{ type: 'italic' }])
  })
  it('reads odt', async () => {
    const zip = new JSZip()
    zip.file('content.xml', '<office:document-content xmlns:office="o" xmlns:text="t" xmlns:style="s" xmlns:fo="f"><office:automatic-styles><style:style style:name="T1"><style:text-properties fo:font-style="italic"/></style:style></office:automatic-styles><office:body><office:text><text:h text:outline-level="1">Dawn</text:h><text:p>A <text:span text:style-name="T1">red</text:span><text:s text:c="1"/>sky.</text:p><text:h text:outline-level="1">Dusk</text:h><text:p>Dark.</text:p></office:text></office:body></office:document-content>')
    const p = await load('a.odt', await zip.generateAsync({ type: 'nodebuffer' }))
    expect(shape(p)).toEqual([['chapter', 'Dawn', 'A red sky.'], ['chapter', 'Dusk', 'Dark.']])
  })
  it('reads rich text escapes and skips hidden groups', async () => {
    const p = await load('a.rtf', String.raw`{\rtf1\ansi{\fonttbl{\f0 Times;}}{\*\generator X;}\pard Caf\'e9 \u8212?\~ok\par\pard {\b Bold}\b0  plain\par}`)
    expect(shape(p)[0].slice(2)).toEqual(['Caf\u00e9 \u2014\u00a0ok', 'Bold plain'])
  })
  it('reads a file saved by Word in the old .doc format', async () => {
    const { project } = await importFile('tests/fixtures/word97.doc')
    expect(project.doc.content).toHaveLength(3)
    expect(paragraphText(project.doc.content[0].content[1])).toBe('\u201cCaf\u00e9 \u2014 quoted.\u201d')
  })
  it('joins neighboring text with the same formatting', async () => {
    const p = await load('a.rtf', String.raw`{\rtf1 {\b a}{\b b}\u8212? c\par}`)
    expect(p.doc.content[0].content[0].content!.map((t) => t.text)).toEqual(['ab', '\u2014 c'])
  })
  it('gives an empty file one empty chapter', async () => {
    expect(shape(await load('a.txt', ''))).toEqual([['chapter', '', '']])
  })
  it('rejects damaged files', async () => {
    await expect(load('a.docx', 'nope')).rejects.toThrow()
    await expect(load('a.epub', 'nope')).rejects.toThrow()
  })
})
