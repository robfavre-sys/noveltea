import { _electron, test as base, type ElectronApplication, type Page } from '@playwright/test'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { chapter } from './prose'


// Emptied before each run by setup.ts.
export const ROOT = resolve('.tmp/e2e')
mkdirSync(ROOT, { recursive: true })

export type Fixture = { dir: string; launch: (...args: string[]) => Promise<{ app: ElectronApplication; page: Page }>; page: Page; app: ElectronApplication }

export const test = base.extend<Fixture>({
  dir: async ({}, use) => {
    const dir = mkdtempSync(join(ROOT, 't-'))
    await use(dir)
  },
  launch: async ({ dir }, use) => {
    const open: ElectronApplication[] = []
    await use(async (...args) => {
      const app = await _electron.launch({
        ...(process.env.NOVELTEA_EXE && { executablePath: resolve(process.env.NOVELTEA_EXE) }),
        args: [...(process.env.NOVELTEA_EXE ? [] : [resolve('.')]), `--user-data-dir=${join(dir, 'data')}`, ...args], env: { ...process.env, NOVELTEA_DOCUMENTS: dir } as Record<string, string>
      })
      open.push(app)
      const page = await app.firstWindow()
      await page.waitForFunction(() => !!window.editor && !!document.querySelector('.card'))
      return { app, page }
    })
    await Promise.all(open.map((a) => a.evaluate(({ app }) => app.exit(0)).catch(() => {})))
  },
  app: async ({ launch }, use) => {
    const { app } = await launch()
    await use(app)
  },
  page: async ({ app }, use) => use(await app.firstWindow())
})
export { expect } from '@playwright/test'

export { chapter, prose } from './prose'

export const load = (page: Page, chapters: ReturnType<typeof chapter>[], titles: 'named' | 'numbered' = 'numbered') =>
  page.evaluate(([c, t]) => window.editor.load({ type: 'doc', content: c }, 'writing', t, []), [chapters, titles] as const)
export const texts = (page: Page) => page.evaluate(() => window.editor.doc.content.map((c) => c.content.map((p) => (p.content ?? []).map((t) => t.text).join(''))))
export const text = async (page: Page) => (await texts(page)).map((c) => c.join('\n')).join('\n===\n')
export const menu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('menu').getByText(item, { exact: true }).click()
  if (await page.getByRole('menu').isVisible()) await page.keyboard.press('Escape')
}
/** Answers the next system file dialogs with a path, or cancels them. */
export const pick = (app: ElectronApplication, path: string | null) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: !path, filePaths: path ? [path] : [] })
    dialog.showSaveDialog = async () => ({ canceled: !path, filePath: path ?? '' })
  }, path)
export const boxes = (app: ElectronApplication, response: number) =>
  app.evaluate(({ dialog }, response) => {
    const g = globalThis as unknown as { shown: string[] }
    g.shown = []
    dialog.showMessageBox = (async (_: unknown, o: { message: string }) => (g.shown.push(o.message), { response, checkboxChecked: false })) as never
  }, response)
export const shown = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { shown: string[] }).shown)
