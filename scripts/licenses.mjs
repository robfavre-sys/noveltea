// Collects the license of every package bundled into the app, walking from the ones the code imports.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const roots = ['@fontsource-variable/epunda-slab', 'react', 'react-dom', 'prosemirror-commands', 'prosemirror-history', 'prosemirror-keymap', 'prosemirror-model', 'prosemirror-state', 'prosemirror-transform', 'prosemirror-view', 'nspell', 'dictionary-en', 'docx', 'mammoth', 'word-extractor', 'jszip', '@xmldom/xmldom', 'marked', 'htmlparser2']
const seen = new Map()
function find(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    const path = join(dir, 'node_modules', name)
    if (existsSync(join(path, 'package.json'))) return path
    if (dirname(dir) === dir) return null
  }
}
function visit(name, from) {
  const path = find(name, from)
  if (!path || seen.has(path)) return
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
  const files = readdirSync(path).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f))
  const text = files.map((f) => readFileSync(join(path, f), 'utf8').trim()).join('\n\n') || `License: ${pkg.license}`
  seen.set(path, `${pkg.name} ${pkg.version}\n\n${text}`)
  for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep, path)
}
roots.forEach((r) => visit(r, process.cwd()))
writeFileSync('build/licenses.txt', [...seen.values()].join(`\n\n${'-'.repeat(72)}\n\n`) + '\n')
console.log(`${seen.size} licenses`)
