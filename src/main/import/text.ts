import { BlockBuilder, type Block } from './blocks'

export function decode(data: Uint8Array): string {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder('utf-16le').decode(data)
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder('utf-16be').decode(data)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data)
  } catch {
    return new TextDecoder('windows-1252').decode(data)
  }
}

/** Joins lines only when the file was wrapped at a fixed width with blank lines between paragraphs. */
function isHardWrapped(lines: string[]): boolean {
  const full = lines.filter((l) => l.trim())
  if (full.length < 8 || full.some((l) => l.length > 100)) return false
  const followed = lines.filter((l, i) => l.trim() && lines[i + 1]?.trim())
  return followed.length > full.length * 0.4 && followed.filter((l) => l.length > 45).length > followed.length * 0.7
}

export function plainBlocks(text: string): Block[] {
  const lines = text.replace(/\f/g, '\n\f\n').split(/\r\n|\r|\n/)
  const out = new BlockBuilder()
  if (isHardWrapped(lines)) {
    let open = false
    for (const line of lines) {
      if (line === '\f') out.pageBreak()
      if (!line.trim()) open = false
      else {
        if (!open) out.start()
        out.text(open ? ' ' + line.trim() : line.trim())
        open = true
      }
    }
  } else
    for (const line of lines) {
      if (line === '\f') {
        out.pageBreak()
        continue
      }
      out.start()
      out.text(line)
    }
  return out.done()
}
