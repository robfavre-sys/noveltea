import { marked } from 'marked'
import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import WordExtractor from 'word-extractor'
import type { Project } from '../../shared/types'
import type { Block } from './blocks'
import { toProject } from './chapters'
import { htmlBlocks } from './html'
import { docxBlocks, epubBlocks, odtBlocks } from './packages'
import { rtfBlocks } from './rtf'
import { decode, plainBlocks } from './text'

export const IMPORT_EXTENSIONS = ['docx', 'doc', 'odt', 'rtf', 'txt', 'md', 'markdown', 'html', 'htm', 'epub']

async function readBlocks(data: Buffer, ext: string): Promise<Block[]> {
  // Many .doc files are really rich text or .docx inside, so the content decides.
  if (data.subarray(0, 5).toString('latin1') === '{\\rtf') return rtfBlocks(data)
  if (ext === 'doc' && data.subarray(0, 2).toString('latin1') === 'PK') ext = 'docx'
  switch (ext) {
    case 'docx': return docxBlocks(data)
    case 'doc': return plainBlocks((await new WordExtractor().extract(data)).getBody({ filterUnicode: false }))
    case 'odt': return odtBlocks(data)
    case 'epub': return epubBlocks(data)
    case 'html': case 'htm': return htmlBlocks(decode(data))
    case 'md': case 'markdown': return htmlBlocks(await marked.parse(decode(data)))
    default: return plainBlocks(decode(data))
  }
}

export async function importFile(path: string): Promise<{ name: string; project: Project }> {
  const ext = extname(path)
  const data = await readFile(path)
  return { name: basename(path, ext), project: toProject(await readBlocks(data, ext.slice(1).toLowerCase())) }
}
