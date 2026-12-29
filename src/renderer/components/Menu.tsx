import type { ReactNode } from 'react'
import { importProject, newProject, openProject, saveVersion, set, setMode, setTheme, useStore, type State } from '../store'
import { Icon, useDismiss } from './ui'

const go = (patch: Partial<State>) => () => set({ menuOpen: false, ...patch })

function Item({ children, onClick, checked, hint }: { children: ReactNode; onClick: () => void; checked?: boolean; hint?: string }) {
  return (
    <button role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} className={checked ? 'checked' : ''} onClick={onClick}>
      <span>{children}</span>{hint && <kbd>{hint}</kbd>}
    </button>
  )
}

export function Menu() {
  const { menuOpen, mode, theme, chaptersOpen, formattingOpen } = useStore((s) => s)
  const ref = useDismiss(menuOpen, go({}))
  return (
    <div className="menu" ref={ref}>
      <button className="plain menu-button" aria-label="Menu" aria-expanded={menuOpen} onClick={() => set({ menuOpen: !menuOpen })}><Icon name="menu" size={32} /></button>
      {menuOpen && (
        <div className="menu-list" role="menu" aria-label="Menu">
          <h3>File</h3>
          <Item onClick={newProject}>New</Item>
          <Item onClick={() => openProject()}>Open</Item>
          <Item onClick={saveVersion}>Save a version</Item>
          <Item onClick={go({ dialog: 'versions' })}>Versions</Item>
          <Item onClick={importProject}>Import</Item>
          <Item onClick={go({ dialog: 'export' })}>Print or Export</Item>
          <Item onClick={go({ findOpen: true })} hint="Ctrl-F">{mode === 'writing' ? 'Find and replace' : 'Find'}</Item>
          <h3>Panels</h3>
          <Item onClick={go({ chaptersOpen: !chaptersOpen })} hint="F1">Chapters</Item>
          <Item onClick={go({ dialog: 'notes' })} hint="F2">Notes</Item>
          <Item onClick={go({ formattingOpen: !formattingOpen })} hint="F3">Formatting</Item>
          <h3>Mode</h3>
          <Item checked={mode === 'writing'} onClick={() => { setMode('writing'); go({})() }}>Writing</Item>
          <Item checked={mode === 'editing'} onClick={() => { setMode('editing'); go({})() }}>Editing</Item>
          <h3>Color theme</h3>
          <Item checked={theme === 'standard'} onClick={() => setTheme('standard')}>Standard</Item>
          <Item checked={theme === 'dark'} onClick={() => setTheme('dark')}>Dark</Item>
          <Item checked={theme === 'reduced'} onClick={() => setTheme('reduced')}>Reduced blue light</Item>
          <hr />
          <Item onClick={go({ dialog: 'settings' })}>Project settings</Item>
          <Item onClick={go({ dialog: 'credits' })}>Credits</Item>
        </div>
      )}
    </div>
  )
}
