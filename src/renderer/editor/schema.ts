import { Schema, type Node } from 'prosemirror-model'

export const schema = new Schema({
  nodes: {
    doc: { content: 'chapter+' },
    chapter: {
      content: 'paragraph+',
      isolating: true,
      defining: true,
      attrs: { id: { default: '' }, kind: { default: 'chapter' }, title: { default: '' }, notes: { default: '' } },
      toDOM: (n) => ['section', { 'data-id': n.attrs.id }, 0]
    },
    paragraph: {
      content: 'text*',
      attrs: { align: { default: 'left' } },
      parseDOM: ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'blockquote', 'pre'].map((tag) => ({
        tag,
        getAttrs: (el: HTMLElement) => ({ align: el.style.textAlign === 'center' || el.getAttribute('align') === 'center' || el.classList.contains('center') ? 'center' : 'left' })
      })),
      toDOM: (n) => ['p', n.attrs.align === 'center' ? { class: 'center' } : {}, 0]
    },
    text: {}
  },
  marks: {
    bold: {
      parseDOM: [{ tag: 'b', getAttrs: (el: HTMLElement) => el.style.fontWeight !== 'normal' && null }, { tag: 'strong' },
        { style: 'font-weight', getAttrs: (v: string) => /^(bold|[6-9]\d\d)/.test(v) && null }],
      toDOM: () => ['b', 0]
    },
    italic: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }], toDOM: () => ['i', 0] },
    underline: { parseDOM: [{ tag: 'u' }, { style: 'text-decoration', getAttrs: (v: string) => v.includes('underline') && null }], toDOM: () => ['u', 0] },
    comment: { attrs: { id: {} }, inclusive: false, excludes: '', toDOM: (m) => ['span', { class: 'comment', 'data-comment': m.attrs.id }, 0] }
  }
})

/** Visits only the paragraphs that differ between two versions of the document. */
export function changedParagraphs(before: Node, after: Node, visit: (p: Node, pos: number) => void): void {
  const chapters = new Set<Node>()
  const paragraphs = new Set<Node>()
  before.forEach((c) => {
    chapters.add(c)
  })
  const unmatched = new Set<Node>()
  after.forEach((c) => unmatched.add(c))
  before.forEach((c) => {
    if (!unmatched.has(c)) c.forEach((p) => void paragraphs.add(p))
  })
  after.forEach((c, at) => {
    if (!chapters.has(c)) c.forEach((p, off) => void (paragraphs.has(p) || visit(p, at + 1 + off)))
  })
}
