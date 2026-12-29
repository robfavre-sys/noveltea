import { BrowserWindow } from 'electron'
import type { Manuscript } from '../../shared/manuscript'
import { newId, type ExportFormat } from '../../shared/types'
import { printPages } from '../offline'
import { toDocx, toEpub, toRtf, toText } from './files'
import { toHtml, toPrintHtml } from './html'

async function withPage<T>(m: Manuscript, work: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const id = newId()
  printPages.set(id, toPrintHtml(m))
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try {
    await win.loadURL(`app://print/${id}`)
    return await work(win)
  } finally {
    printPages.delete(id)
    win.destroy()
  }
}

export function exportManuscript(m: Manuscript, format: ExportFormat): Promise<Buffer | string> {
  switch (format) {
    case 'docx': return toDocx(m)
    case 'epub': return toEpub(m)
    case 'doc': return Promise.resolve(toRtf(m))
    case 'html': return Promise.resolve(toHtml(m))
    case 'txt': return Promise.resolve('\ufeff' + toText(m))
    case 'pdf': return withPage(m, (win) => win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: false, margins: { top: 0, bottom: 0, left: 0, right: 0 } }))
  }
}

/** Resolves false when the person cancels the system print dialog. */
export const printManuscript = (m: Manuscript): Promise<boolean> =>
  withPage(m, (win) => new Promise((done, fail) =>
    win.webContents.print({ silent: false, pageSize: 'Letter', margins: { marginType: 'none' } }, (ok, reason) => {
      if (ok) done(true)
      else if (/cancel/i.test(reason)) done(false)
      else fail(new Error(reason))
    })))
