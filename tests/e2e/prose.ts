export const para = (text: string) => ({ type: 'paragraph' as const, content: text ? [{ type: 'text' as const, text }] : undefined })
export const chapter = (id: string, texts: string[]) => ({ type: 'chapter' as const, attrs: { id, kind: 'chapter' as const, title: '', notes: '' }, content: texts.map(para) })

const VOCAB = 'the a morning harbor light came slowly over town nobody was awake to see it she walked along quiet road and thought of letters her brother had written before winter when river froze'.split(' ')
export function prose(words: number, seed = 1): string {
  let s = seed
  const out: string[] = []
  for (let i = 0; i < words; i++) {
    s = (s * 48271) % 2147483647
    out.push(VOCAB[s % VOCAB.length])
  }
  return out.join(' ')
}
