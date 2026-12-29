import { createHash } from 'node:crypto'
import { copyFile, mkdir, open, readFile, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import JSZip from 'jszip'
import { docWords } from '../shared/manuscript'
import { FORMAT, newId, newProject, type Project, type VersionInfo } from '../shared/types'

export const EXT = '.noveltea'
export type StoredVersion = VersionInfo & { data: string }
export type Stored = { project: Project; versions: StoredVersion[] }

export class NewerFormatError extends Error {}

export const nameOf = (path: string) => basename(path).replace(/\.noveltea$/i, '')
export const exists = (path: string) => stat(path).then(() => true, () => false)

export const backupPath = (path: string, backupDir: string) =>
  join(backupDir, `${nameOf(path)}-${createHash('sha1').update(path.toLowerCase()).digest('hex').slice(0, 10)}${EXT}`)

export function parseProject(json: string): Project {
  const raw = JSON.parse(json)
  if (typeof raw?.format !== 'number' || raw.doc?.type !== 'doc' || !Array.isArray(raw.doc.content) || !raw.doc.content.length)
    throw new Error('Not a NovelTea project')
  if (raw.format > FORMAT) throw new NewerFormatError('This project was saved by a newer version of NovelTea.')
  const base = newProject()
  return { ...base, ...raw, settings: { ...base.settings, ...raw.settings } }
}

export async function readProject(path: string): Promise<Stored> {
  const zip = await JSZip.loadAsync(await readFile(path), { checkCRC32: true })
  const main = zip.file('project.json')
  if (!main) throw new Error('Not a NovelTea project')
  const project = parseProject(await main.async('string'))
  const index: VersionInfo[] = JSON.parse((await zip.file('versions.json')?.async('string')) ?? '[]')
  const versions: StoredVersion[] = []
  for (const info of index) {
    const data = await zip.file(`versions/${info.id}.json`)?.async('string')
    if (data) versions.push({ ...info, data })
  }
  return { project, versions }
}

const TRANSIENT = new Set(['EPERM', 'EACCES', 'EBUSY'])

/** Cloud sync and antivirus tools hold files briefly, so a locked file is worth a few tries. */
export async function retry<T>(work: () => Promise<T>, attempts = 6, wait = 80): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await work()
    } catch (e) {
      if (i >= attempts || !TRANSIENT.has((e as NodeJS.ErrnoException).code ?? '')) throw e
      await new Promise((r) => setTimeout(r, wait * i))
    }
  }
}

/** Writes beside the target and swaps it in, so a crash leaves either the old file or the new one. */
export async function writeAtomic(path: string, data: Buffer | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}-${newId().slice(0, 8)}.tmp`
  try {
    const handle = await open(temp, 'w')
    try {
      await handle.writeFile(data)
      await handle.sync()
    } finally {
      await handle.close()
    }
    await retry(() => rename(temp, path))
  } catch (e) {
    await rm(temp, { force: true }).catch(() => {})
    throw e
  }
}

export async function writeProject(path: string, { project, versions }: Stored, backupDir: string): Promise<void> {
  const zip = new JSZip()
  zip.file('project.json', JSON.stringify(project))
  zip.file('versions.json', JSON.stringify(versions.map(({ id, created, words }) => ({ id, created, words }))))
  for (const v of versions) zip.file(`versions/${v.id}.json`, v.data)
  const data = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 3 } })
  await mkdir(backupDir, { recursive: true })
  if (await exists(path)) await copyFile(path, backupPath(path, backupDir)).catch(() => {})
  await writeAtomic(path, data)
}

export const makeVersion = (project: Project): StoredVersion => ({
  id: newId(), created: Date.now(), words: docWords(project.doc), data: JSON.stringify(project)
})

export async function freePath(dir: string, name: string): Promise<string> {
  for (let n = 1; ; n++) {
    const path = join(dir, `${n === 1 ? name : `${name} ${n}`}${EXT}`)
    if (!(await exists(path))) return path
  }
}

/** Null when Windows would not accept the name for a file. */
export function cleanName(name: string): string | null {
  const s = name.trim().replace(/[. ]+$/, '')
  if (!s || s.length > 120 || /[<>:"/\\|?*\u0000-\u001f]/.test(s) || /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s)) return null
  return s
}
