export type Style = { bold?: boolean; italic?: boolean; underline?: boolean }
export type ImportRun = Style & { text: string }
export type Block =
  | { type: 'text'; level: number; center: boolean; runs: ImportRun[] } // level 0 is body text, 1 to 6 are headings
  | { type: 'pagebreak' }
export type TextBlock = Extract<Block, { type: 'text' }>

export const blockText = (b: TextBlock) => b.runs.map((r) => r.text).join('')

/** Collects styled text into blocks. A line break starts a new paragraph. */
export class BlockBuilder {
  readonly blocks: Block[] = []
  private open: TextBlock | null = null

  start(level = 0, center = false): void {
    this.end()
    this.open = { type: 'text', level, center, runs: [] }
  }
  text(text: string, { bold, italic, underline }: Style = {}): void {
    if (!text) return
    this.open ??= { type: 'text', level: 0, center: false, runs: [] }
    this.open.runs.push({ text, ...(bold && { bold }), ...(italic && { italic }), ...(underline && { underline }) })
  }
  line(): void {
    const { level, center } = this.open ?? { level: 0, center: false }
    this.start(level, center)
  }
  pageBreak(): void {
    const open = this.open
    this.open = null
    if (open && blockText(open).trim()) this.blocks.push(open)
    this.blocks.push({ type: 'pagebreak' })
    if (open) this.open = { ...open, runs: [] }
  }
  end(): void {
    if (this.open) this.blocks.push(this.open)
    this.open = null
  }
  done(): Block[] {
    this.end()
    return this.blocks
  }
}
