import { app, BrowserWindow, dialog, ipcMain, Menu, type FileFilter } from 'electron'
import { readFileSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { dirname, extname, join, resolve } from 'node:path'
import type { WindowAction } from '../shared/api'
import { buildManuscript } from '../shared/manuscript'
import { newProject, type ExportFormat, type ExportRange, type OpenedProject, type Project, type SaveResult, type Theme, type VersionInfo } from '../shared/types'
import { exportManuscript, printManuscript } from './export'
import { IMPORT_EXTENSIONS, importFile } from './import'
import { lockDown, serveLocally } from './offline'
import { backupPath, cleanName, exists, EXT, freePath, makeVersion, nameOf, NewerFormatError, parseProject, readProject, retry, writeAtomic, writeProject, type StoredVersion } from './storage'

lockDown()

const FILTER: FileFilter[] = [{ name: 'NovelTea project', extensions: ['noveltea'] }]
const BACKGROUND: Record<Theme, string> = { standard: '#e0e5f8', dark: '#0e0f13', reduced: '#ecdcbb' }
const EXPORTS: Record<ExportFormat, string> = { docx: 'Word document', doc: 'Word 97-2003 document', pdf: 'PDF', html: 'Web page', txt: 'Plain text', epub: 'EPUB ebook' }

type AppState = { theme: Theme; last: string | null }
let state: AppState = { theme: 'standard', last: null }
let win: BrowserWindow | null = null
let current: { path: string; versions: StoredVersion[] } | null = null
let closing = false

const statePath = () => join(app.getPath('userData'), 'settings.json')
const backups = () => join(app.getPath('userData'), 'backups')
const projectsDir = () => join(process.env.NOVELTEA_DOCUMENTS ?? app.getPath('documents'), 'NovelTea')
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

const saveState = () => writeAtomic(statePath(), JSON.stringify(state)).catch(() => {})

/** One file operation at a time, so saves cannot overtake each other. */
let queue: Promise<unknown> = Promise.resolve()
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work)
  queue = next.catch(() => {})
  return next
}

const infos = (versions: StoredVersion[]): VersionInfo[] =>
  versions.map(({ id, created, words }) => ({ id, created, words })).sort((a, b) => b.created - a.created)

function activate(path: string, project: Project, versions: StoredVersion[], message?: string): OpenedProject {
  current = { path, versions }
  state.last = path
  void saveState()
  return { name: nameOf(path), path, project, versions: infos(versions), message }
}

async function create(path: string, project: Project): Promise<OpenedProject> {
  await writeProject(path, { project, versions: [] }, backups())
  return activate(path, project, [])
}

const showError = (message: string, detail = '') =>
  win && dialog.showMessageBox(win, { type: 'none', title: 'NovelTea', message, detail, buttons: ['OK'], noLink: true })

async function load(path: string): Promise<OpenedProject | null> {
  try {
    const { project, versions } = await readProject(path)
    return activate(path, project, versions)
  } catch (e) {
    const backup = backupPath(path, backups())
    const saved = e instanceof NewerFormatError ? null : await readProject(backup).catch(() => null)
    if (!saved) {
      await showError(`${nameOf(path)} could not be opened.`, errorText(e))
      return null
    }
    const { response } = await dialog.showMessageBox(win!, {
      type: 'none', title: 'NovelTea', message: `${nameOf(path)} could not be opened.`,
      detail: 'An earlier copy is available. It will open as a separate project.', buttons: ['Open earlier copy', 'Cancel'], defaultId: 0, cancelId: 1, noLink: true
    })
    if (response !== 0) return null
    const target = await freePath(dirname(path), `${nameOf(path)} recovered`)
    await writeProject(target, saved, backups())
    return activate(target, saved.project, saved.versions)
  }
}

async function firstProject(): Promise<OpenedProject> {
  const asked = pathFromArgs(process.argv)
  for (const path of [asked, state.last]) {
    if (!path || !(await exists(path))) continue
    const opened = await load(path)
    if (opened) return opened
  }
  return create(await freePath(projectsDir(), 'Untitled'), newProject())
}

const save = (project: Project): Promise<SaveResult> =>
  inOrder(async () => {
    if (!current) return { ok: false, error: 'No project is open.' }
    try {
      await writeProject(current.path, { project, versions: current.versions }, backups())
      return { ok: true }
    } catch (e) {
      return { ok: false, error: errorText(e) }
    }
  })

async function addVersion(project: Project): Promise<StoredVersion[]> {
  const versions = [...current!.versions, makeVersion(project)]
  await writeProject(current!.path, { project, versions }, backups())
  current!.versions = versions
  return versions
}

const samePath = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase()

function handlers(): void {
  ipcMain.handle('bootstrap', () => inOrder(firstProject))

  ipcMain.handle('new', () => inOrder(async () => {
    const { filePath } = await dialog.showSaveDialog(win!, {
      title: 'New project', defaultPath: await freePath(projectsDir(), 'Untitled'), filters: FILTER, buttonLabel: 'Create'
    })
    if (!filePath) return null
    const path = extname(filePath).toLowerCase() === EXT ? filePath : filePath + EXT
    if (current && samePath(path, current.path)) {
      await showError('That project is open now.', 'Choose a different name for the new project.')
      return null
    }
    try {
      return await create(path, newProject())
    } catch (e) {
      await showError('The project could not be created.', errorText(e))
      return null
    }
  }))

  ipcMain.handle('open', (_, given?: string) => inOrder(async () => {
    let path = given
    if (!path) {
      const picked = await dialog.showOpenDialog(win!, { title: 'Open', defaultPath: current ? dirname(current.path) : projectsDir(), filters: FILTER, properties: ['openFile'] })
      path = picked.filePaths[0]
    }
    return path ? load(path) : null
  }))

  ipcMain.handle('import', () => inOrder(async () => {
    const picked = await dialog.showOpenDialog(win!, {
      title: 'Import', properties: ['openFile'], filters: [{ name: 'Documents', extensions: IMPORT_EXTENSIONS }]
    })
    const source = picked.filePaths[0]
    if (!source) return null
    try {
      const { name, project } = await importFile(source)
      return await create(await freePath(projectsDir(), cleanName(name) ?? 'Imported'), project)
    } catch (e) {
      await showError('The file could not be imported.', errorText(e))
      return null
    }
  }))

  ipcMain.handle('save', (_, project: Project) => save(project))

  ipcMain.handle('save-version', (_, project: Project) => inOrder(async () => {
    try {
      return infos(await addVersion(project))
    } catch (e) {
      await showError('The version could not be saved.', errorText(e))
      return null
    }
  }))

  ipcMain.handle('restore-version', (_, project: Project, id: string) => inOrder(async () => {
    try {
      const wanted = current!.versions.find((v) => v.id === id)
      if (!wanted) return null
      const restored = parseProject(wanted.data)
      const versions = await addVersion(project)
      await writeProject(current!.path, { project: restored, versions }, backups())
      return activate(current!.path, restored, versions)
    } catch (e) {
      await showError('The version could not be opened.', errorText(e))
      return null
    }
  }))

  ipcMain.handle('rename', (_, wanted: string) => inOrder(async () => {
    const name = cleanName(wanted)
    if (!name) return { error: 'That name can\u2019t be used for a file.' }
    const from = current!.path
    const to = join(dirname(from), name + EXT)
    if (to === from) return { name }
    if (!samePath(from, to) && (await exists(to))) return { error: 'A project with that name already exists.' }
    try {
      await retry(() => rename(from, to))
    } catch (e) {
      return { error: errorText(e) }
    }
    current!.path = state.last = to
    void saveState()
    return { name }
  }))

  ipcMain.handle('export', async (_, project: Project, range: ExportRange, format: ExportFormat) => {
    const name = nameOf(current!.path)
    const { filePath } = await dialog.showSaveDialog(win!, {
      title: 'Export', defaultPath: join(dirname(current!.path), `${name}.${format}`), filters: [{ name: EXPORTS[format], extensions: [format] }]
    })
    if (!filePath) return false
    try {
      await writeAtomic(filePath, await exportManuscript(buildManuscript(name, project, range), format))
      return true
    } catch (e) {
      await showError('The export did not finish.', errorText(e))
      return false
    }
  })

  ipcMain.handle('print', async (_, project: Project, range: ExportRange) => {
    try {
      return await printManuscript(buildManuscript(nameOf(current!.path), project, range))
    } catch (e) {
      await showError('The manuscript could not be printed.', errorText(e))
      return false
    }
  })

  ipcMain.on('theme', (_, theme: Theme) => {
    state.theme = theme
    win?.setBackgroundColor(BACKGROUND[theme])
    void saveState()
  })
  ipcMain.on('window', (_, action: WindowAction) => {
    if (action === 'cut' || action === 'copy' || action === 'paste') return win?.webContents[action]()
    if (action === 'minimize') win?.minimize()
    else if (action === 'close') win?.close()
    else if (win?.isMaximized()) win.unmaximize()
    else win?.maximize()
  })
  ipcMain.on('close-ready', (_, saved: boolean) => {
    clearTimeout(closeTimer)
    if (saved) finishClose()
    else void confirmClose()
  })
}

let closeTimer: NodeJS.Timeout | undefined
function finishClose(): void {
  closing = true
  win?.close()
}
async function confirmClose(): Promise<void> {
  const { response } = await dialog.showMessageBox(win!, {
    type: 'none', title: 'NovelTea', message: 'Your latest changes could not be saved.', detail: 'Closing now will lose them.',
    buttons: ['Keep NovelTea open', 'Close without saving'], defaultId: 0, cancelId: 0, noLink: true
  })
  if (response === 1) finishClose()
}

const pathFromArgs = (args: string[]) => args.slice(1).find((a) => a.toLowerCase().endsWith(EXT)) ?? null

function createWindow(): void {
  win = new BrowserWindow({
    width: 1440, height: 1024, minWidth: 860, minHeight: 560, frame: false, show: false, title: 'NovelTea',
    backgroundColor: BACKGROUND[state.theme],
    webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  win.once('ready-to-show', () => win?.show())
  win.on('maximize', () => win?.webContents.send('maximized', true))
  win.on('unmaximize', () => win?.webContents.send('maximized', false))
  win.on('close', (e) => {
    if (closing || win?.webContents.isCrashed()) return
    e.preventDefault()
    win?.webContents.send('close-request')
    clearTimeout(closeTimer)
    closeTimer = setTimeout(() => void confirmClose(), 15000)
  })
  win.on('closed', () => (win = null))
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  void win.loadURL(`app://noveltea/index.html?theme=${state.theme}`)
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_, argv) => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
    const path = pathFromArgs(argv)
    if (path) win?.webContents.send('open-path', path)
  })
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    try {
      state = { ...state, ...JSON.parse(readFileSync(statePath(), 'utf8')) }
    } catch {
      // First launch, or unreadable settings: defaults apply.
    }
    serveLocally(join(__dirname, '../renderer'))
    handlers()
    createWindow()
  })
}
