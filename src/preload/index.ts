import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/api'

const on = <T>(channel: string) => (cb: (value: T) => void) => {
  const listener = (_: unknown, value: T) => cb(value)
  ipcRenderer.on(channel, listener)
  return () => void ipcRenderer.off(channel, listener)
}

const api: Api = {
  bootstrap: () => ipcRenderer.invoke('bootstrap'),
  newProject: () => ipcRenderer.invoke('new'),
  openProject: (path) => ipcRenderer.invoke('open', path),
  importProject: () => ipcRenderer.invoke('import'),
  save: (project) => ipcRenderer.invoke('save', project),
  saveVersion: (project) => ipcRenderer.invoke('save-version', project),
  restoreVersion: (project, id) => ipcRenderer.invoke('restore-version', project, id),
  rename: (name) => ipcRenderer.invoke('rename', name),
  exportFile: (project, range, format) => ipcRenderer.invoke('export', project, range, format),
  print: (project, range) => ipcRenderer.invoke('print', project, range),
  setTheme: (theme) => ipcRenderer.send('theme', theme),
  windowAction: (action) => ipcRenderer.send('window', action),
  closeReady: (saved) => ipcRenderer.send('close-ready', saved),
  onMaximized: on('maximized'),
  onCloseRequest: on<void>('close-request'),
  onOpenPath: on('open-path')
}
contextBridge.exposeInMainWorld('noveltea', api)
