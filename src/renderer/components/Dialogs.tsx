import license from '../../../node_modules/@fontsource-variable/epunda-slab/LICENSE?raw'
import { useState } from 'react'
import type { ExportFormat, RangeUnit } from '../../shared/types'
import { edit, editor, exportProject, printProject, restoreVersion, set, setSettings, setSpecial, useStore } from '../store'
import { Choices, Modal, Stepper } from './ui'

const close = () => {
  set({ dialog: null })
  editor.focus()
}

function NotesDialog() {
  const notes = useStore((s) => s.notes)
  return <Modal title="Notes" className="notes" onClose={close}><textarea aria-label="Project notes" autoFocus spellCheck={false} value={notes} onChange={(e) => edit({ notes: e.target.value })} /></Modal>
}

const FORMATS: [ExportFormat, string][] = [['docx', 'Word (.docx)'], ['doc', 'Word (.doc)'], ['pdf', 'PDF'], ['html', 'HTML'], ['txt', 'Plain text'], ['epub', 'Ebook (.epub)']]

function ExportDialog() {
  const [part, setPart] = useState<'all' | 'first'>('all')
  const [count, setCount] = useState(3)
  const [unit, setUnit] = useState<Exclude<RangeUnit, 'all'>>('chapters')
  const [format, setFormat] = useState<ExportFormat>('docx')
  const [busy, setBusy] = useState(false)
  const range = part === 'all' ? { unit: 'all' as const, count: 0 } : { unit, count }
  const run = async (work: () => Promise<boolean>) => {
    setBusy(true)
    const done = await work().finally(() => setBusy(false))
    if (done) close()
  }
  return (
    <Modal title="Print or Export" onClose={close}>
      <section>
        <Choices name="Selection" value={part} options={[['all', 'Full manuscript'], ['first', 'First']]} onChange={setPart} />
        {part === 'first' && <div className="row">
          <Stepper label="Count" value={count} step={unit === 'words' ? 100 : 1} min={1} max={999999} onChange={setCount} />
          <Choices name="Unit" value={unit} options={[['words', 'words'], ['pages', 'pages'], ['chapters', 'chapters']]} onChange={setUnit} />
        </div>}
      </section>
      <section><Choices name="Format" value={format} options={FORMATS} onChange={setFormat} /></section>
      <div className="actions">
        <button disabled={busy} onClick={() => run(() => printProject(range))}>Print</button>
        <button disabled={busy} className="primary" onClick={() => run(() => exportProject(range, format))}>Export</button>
      </div>
    </Modal>
  )
}

function VersionsDialog() {
  const versions = useStore((s) => s.versions)
  const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short' })
  return (
    <Modal title="Versions" onClose={close}>
      {versions.length === 0 && <p className="quiet">No saved versions</p>}
      <ul className="versions">{versions.map((v) => (
        <li key={v.id}><span>{date.format(v.created)}</span><span className="quiet">{v.words.toLocaleString('en-US')} words</span><button onClick={() => restoreVersion(v.id)}>Open</button></li>
      ))}</ul>
    </Modal>
  )
}

function SettingsDialog() {
  const settings = useStore((s) => s.settings)
  const chapters = useStore((s) => s.chapters)
  const writing = useStore((s) => s.mode === 'writing')
  return (
    <Modal title="Project settings" onClose={close}>
      <section><h3>Font</h3><Choices name="Font" value={settings.font} options={[['times', 'Times New Roman'], ['arial', 'Arial'], ['courier', 'Courier']]} onChange={(font) => setSettings({ font })} /></section>
      <section><h3>Text size</h3><Choices name="Text size" value={settings.size} options={[['standard', 'Standard'], ['large', 'Large'], ['xlarge', 'Extra Large']]} onChange={(size) => setSettings({ size })} /></section>
      <section><h3>Chapter titles</h3><Choices name="Chapter titles" value={settings.titles} options={[['named', 'Named'], ['numbered', 'Numbered']]} onChange={(titles) => setSettings({ titles })} /></section>
      <section className="choices">
        {(['prologue', 'epilogue'] as const).map((kind) => (
          <label key={kind}><input type="checkbox" disabled={!writing} checked={chapters.some((c) => c.kind === kind)} onChange={(e) => setSpecial(kind, e.target.checked)} /><span>{kind === 'prologue' ? 'Prologue' : 'Epilogue'}</span></label>
        ))}
      </section>
    </Modal>
  )
}

const CreditsDialog = () => (
  <Modal title="Credits" className="credits" onClose={close}><p>Epunda Slab by the Epunda Slab Project Authors, used under the SIL Open Font License.</p><pre tabIndex={0}>{license}</pre></Modal>
)

export function Dialogs() {
  switch (useStore((s) => s.dialog)) {
    case 'notes': return <NotesDialog />
    case 'export': return <ExportDialog />
    case 'versions': return <VersionsDialog />
    case 'settings': return <SettingsDialog />
    case 'credits': return <CreditsDialog />
    default: return null
  }
}
