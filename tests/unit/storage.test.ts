import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { backupPath, cleanName, freePath, makeVersion, NewerFormatError, readProject, retry, writeProject } from '../../src/main/storage'
import { newProject } from '../../src/shared/types'

let dir: string, file: string, backups: string
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'noveltea-'))
  file = join(dir, 'Book.noveltea')
  backups = join(dir, 'backups')
})
afterEach(() => rm(dir, { recursive: true, force: true }))

const withNotes = (notes: string) => ({ ...newProject(), notes })

it('round trips a project and its versions', async () => {
  const first = withNotes('one \u201cquoted\u201d \u{1F600}')
  const versions = [makeVersion(first)]
  await writeProject(file, { project: withNotes('two'), versions }, backups)
  const back = await readProject(file)
  expect(back.project.notes).toBe('two')
  expect(JSON.parse(back.versions[0].data)).toEqual(first)
})
it('keeps the previous good copy as a backup and leaves no temp files', async () => {
  await writeProject(file, { project: withNotes('one'), versions: [] }, backups)
  await writeProject(file, { project: withNotes('two'), versions: [] }, backups)
  expect((await readProject(backupPath(file, backups))).project.notes).toBe('one')
  expect((await readdir(dir)).sort()).toEqual(['Book.noveltea', 'backups'])
})
it('rejects damaged files without changing them', async () => {
  await writeProject(file, { project: withNotes('one'), versions: [] }, backups)
  const cut = (await readFile(file)).subarray(0, 200)
  await writeFile(file, cut)
  await expect(readProject(file)).rejects.toThrow()
  expect(await readFile(file)).toEqual(cut)
})
it('refuses files from a newer format', async () => {
  const zip = new JSZip()
  zip.file('project.json', JSON.stringify({ ...newProject(), format: 99 }))
  await writeFile(file, await zip.generateAsync({ type: 'nodebuffer' }))
  await expect(readProject(file)).rejects.toThrow(NewerFormatError)
})
it('reports a failed save and cleans up', async () => {
  await mkdir(file)
  await expect(writeProject(file, { project: newProject(), versions: [] }, backups)).rejects.toThrow()
  expect((await readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([])
})
it('retries only while a file is locked', async () => {
  const busy = Object.assign(new Error(), { code: 'EBUSY' })
  const work = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue('ok')
  expect(await retry(work, 3, 1)).toBe('ok')
  const full = vi.fn().mockRejectedValue(Object.assign(new Error(), { code: 'ENOSPC' }))
  await expect(retry(full, 3, 1)).rejects.toThrow()
  expect(full).toHaveBeenCalledTimes(1)
})
it('finds free names and rejects illegal ones', async () => {
  await writeFile(join(dir, 'Untitled.noveltea'), '')
  expect(await freePath(dir, 'Untitled')).toBe(join(dir, 'Untitled 2.noveltea'))
  expect(cleanName(' My Book. ')).toBe('My Book')
  for (const bad of ['', 'a/b', 'what?', 'CON', '...']) expect(cleanName(bad)).toBeNull()
})
