import { Fragment, Slice, type Node } from 'prosemirror-model'
import { schema } from './schema'

const allowed = new Set(['bold', 'italic', 'underline'])

/** Pasted text becomes plain paragraphs. It can never add chapters, notes or comments. */
export function cleanSlice(slice: Slice): Slice {
  const paragraphs: Node[] = []
  slice.content.descendants((n) => {
    if (n.type !== schema.nodes.paragraph) return !n.isText
    const runs: Node[] = []
    n.forEach((t) => {
      const text = t.text!.replace(/[\t\r\n]+/g, ' ')
      if (text) runs.push(schema.text(text, t.marks.filter((m) => allowed.has(m.type.name))))
    })
    paragraphs.push(n.type.create(n.attrs, runs))
    return false
  })
  if (!paragraphs.length) {
    const inline: Node[] = []
    slice.content.descendants((t) => void (t.isText && inline.push(t.mark(t.marks.filter((m) => allowed.has(m.type.name))))))
    return inline.length ? new Slice(Fragment.from(inline), 0, 0) : Slice.empty
  }
  return new Slice(Fragment.from(paragraphs), 1, 1)
}

export const plainText = (slice: Slice): string => {
  const out: string[] = []
  slice.content.descendants((n) => {
    if (n.isTextblock) {
      out.push(n.textContent)
      return false
    }
    if (n.isText) out.push(n.text!)
    return true
  })
  return out.join('\r\n')
}
