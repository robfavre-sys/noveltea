import type { ExportFormat, ExportRange, OpenedProject, Project, SaveResult, Theme, VersionInfo } from './types'

export type WindowAction = 'minimize' | 'maximize' | 'close' | 'cut' | 'copy' | 'paste'
export type Unsubscribe = () => void

export type Api = {
  bootstrap(): Promise<OpenedProject>
  newProject(): Promise<OpenedProject | null>
  openProject(path?: string): Promise<OpenedProject | null>
  importProject(): Promise<OpenedProject | null>
  save(project: Project): Promise<SaveResult>
  saveVersion(project: Project): Promise<VersionInfo[] | null>
  restoreVersion(project: Project, id: string): Promise<OpenedProject | null>
  rename(name: string): Promise<{ name: string } | { error: string }>
  exportFile(project: Project, range: ExportRange, format: ExportFormat): Promise<boolean>
  print(project: Project, range: ExportRange): Promise<boolean>
  setTheme(theme: Theme): void
  windowAction(action: WindowAction): void
  closeReady(saved: boolean): void
  onMaximized(cb: (maximized: boolean) => void): Unsubscribe
  onCloseRequest(cb: () => void): Unsubscribe
  onOpenPath(cb: (path: string) => void): Unsubscribe
}
