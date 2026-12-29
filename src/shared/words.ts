const WORD = /[^\s]*[\p{L}\p{N}][^\s]*/gu

export const countWords = (text: string): number => text.match(WORD)?.length ?? 0

/** Offset just past the nth word, or null when the text has fewer words. */
export function endOfWord(text: string, n: number): number | null {
  let seen = 0
  for (const m of text.matchAll(WORD)) if (++seen === n) return m.index + m[0].length
  return null
}
