import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import { toDocx, toEpub, toRtf } from '../src/main/export/files'
import { buildManuscript } from '../src/shared/manuscript'
import { newProject } from '../src/shared/types'
import { chapter, prose } from './e2e/prose'
it('writes samples', async () => {
  const p = newProject()
  p.doc.content = [1, 2, 3].map((n) => chapter('c' + n, [prose(400, n), '\u201cCaf\u00e9 \u2014 quoted.\u201d', prose(300, n + 9)]))
  p.doc.content[0].content[0].content![0].marks = [{ type: 'italic' }]
  const m = buildManuscript('Sample', p, { unit: 'all', count: 0 })
  mkdirSync('.tmp/samples', { recursive: true })
  writeFileSync('.tmp/samples/s.docx', await toDocx(m))
  writeFileSync('.tmp/samples/s.doc', toRtf(m))
  writeFileSync('.tmp/samples/s.epub', await toEpub(m))
})
