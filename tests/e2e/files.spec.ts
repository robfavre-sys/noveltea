import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { boxes, chapter, expect, load, menu, pick, prose, shown, test, text } from './app'

const quit = async (app: import('@playwright/test').ElectronApplication, page: import('@playwright/test').Page) => {
  const gone = app.waitForEvent('close')
  await page.getByRole('button', { name: 'Close window' }).click().catch(() => {})
  await gone
}

test('saves on close and reopens the same project, mode and theme', async ({ launch, dir }) => {
  const one = await launch()
  await one.page.keyboard.type('Kept text')
  await menu(one.page, 'Dark')
  await menu(one.page, 'Editing')
  await quit(one.app, one.page)
  expect(existsSync(join(dir, 'NovelTea', 'Untitled.noveltea'))).toBe(true)
  const two = await launch()
  expect(await text(two.page)).toBe('Kept text')
  await expect(two.page.locator('.scroller')).toHaveClass(/mode-editing/)
  expect(await two.page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark')
})

test('a forced kill loses nothing already saved', async ({ launch, dir }) => {
  const one = await launch()
  const file = join(dir, 'NovelTea', 'Untitled.noveltea')
  const before = readFileSync(file)
  await one.page.keyboard.type('Safe')
  await one.page.keyboard.press('Control+s')
  expect(await text(one.page)).toBe('Safe')
  await expect.poll(() => readFileSync(file).equals(before)).toBe(false)
  await one.app.evaluate(({ app }) => app.exit(1)).catch(() => {})
  const two = await launch()
  expect(await text(two.page)).toBe('Safe')
})

test('auto-save runs on its own', async ({ page, dir }) => {
  const file = join(dir, 'NovelTea', 'Untitled.noveltea')
  await page.clock.install()
  await page.reload()
  await page.waitForFunction(() => !!document.querySelector('.card'))
  const before = readFileSync(file)
  await page.keyboard.type('Something new')
  await page.clock.runFor(31000)
  await expect.poll(() => readFileSync(file).equals(before)).toBe(false)
})

test('versions can be restored and nothing is lost', async ({ page }) => {
  await page.keyboard.type('First')
  await menu(page, 'Save a version')
  await expect(page.getByText('Version saved')).toBeVisible()
  await page.evaluate(() => window.editor.focus())
  await page.keyboard.type(' second')
  await menu(page, 'Versions')
  await page.getByRole('button', { name: 'Open' }).click()
  await expect.poll(() => text(page)).toBe('First')
  await menu(page, 'Versions')
  await expect(page.locator('.versions li')).toHaveCount(2)
  await page.getByRole('button', { name: 'Open' }).first().click()
  await expect.poll(() => text(page)).toBe('First second')
})

test('new and open save the current project first', async ({ page, app, dir }) => {
  await page.keyboard.type('Old book')
  await pick(app, join(dir, 'Second'))
  await menu(page, 'New')
  await expect(page.locator('.project-name')).toHaveText('Second')
  expect(await text(page)).toBe('')
  await pick(app, join(dir, 'NovelTea', 'Untitled.noveltea'))
  await menu(page, 'Open')
  await expect.poll(() => text(page)).toBe('Old book')
})

test('renames from the header', async ({ page, dir }) => {
  await page.locator('.project-name').click()
  await page.getByLabel('Project name').fill('Red Sky')
  await page.keyboard.press('Enter')
  await expect(page.locator('button.project-name')).toHaveText('Red Sky')
  expect(existsSync(join(dir, 'NovelTea', 'Red Sky.noveltea'))).toBe(true)
  expect(existsSync(join(dir, 'NovelTea', 'Untitled.noveltea'))).toBe(false)
})

test('a failed save is shown and blocks switching and closing', async ({ page, app, dir }) => {
  const file = join(dir, 'NovelTea', 'Untitled.noveltea')
  await page.keyboard.type('Precious')
  rmSync(file)
  mkdirSync(file)
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('alert')).toContainText('Not saved')
  await pick(app, join(dir, 'Other'))
  await menu(page, 'New')
  await page.waitForTimeout(900)
  expect(await text(page)).toBe('Precious')
  await boxes(app, 0)
  await page.getByRole('button', { name: 'Close window' }).click()
  await expect.poll(() => shown(app)).toEqual(['Your latest changes could not be saved.'])
  rmSync(file, { recursive: true })
  await page.keyboard.press('Control+s')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(existsSync(file)).toBe(true)
})

test('a damaged project offers the earlier copy and is left untouched', async ({ page, app, dir }) => {
  const file = join(dir, 'NovelTea', 'Untitled.noveltea')
  await page.keyboard.type('Good')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(400)
  await page.keyboard.type(' more')
  await page.keyboard.press('Control+s')
  await page.waitForTimeout(400)
  await pick(app, join(dir, 'Second'))
  await menu(page, 'New')
  await expect(page.locator('.project-name')).toHaveText('Second')
  writeFileSync(file, 'broken')
  await boxes(app, 0)
  await pick(app, file)
  await menu(page, 'Open')
  await expect(page.locator('.project-name')).toHaveText('Untitled recovered')
  expect(await text(page)).toBe('Good')
  expect(readFileSync(file, 'utf8')).toBe('broken')
})

test('imports without touching the original, then exports', async ({ page, app, dir }) => {
  const source = join(dir, 'Draft.txt')
  const body = 'Chapter One\nHello there.\nChapter Two\nGoodbye.'
  writeFileSync(source, body)
  await pick(app, source)
  await menu(page, 'Import')
  await expect(page.locator('.project-name')).toHaveText('Draft')
  expect(await text(page)).toBe('Hello there.\n===\nGoodbye.')
  expect(readFileSync(source, 'utf8')).toBe(body)
  for (const [label, ext, magic] of [['PDF', 'pdf', '%PDF'], ['Word (.docx)', 'docx', 'PK'], ['Word (.doc)', 'doc', '{\\rtf'], ['Ebook (.epub)', 'epub', 'PK'], ['HTML', 'html', '<!DOC'], ['Plain text', 'txt', '\ufeffChapter 1']]) {
    const out = join(dir, `out.${ext}`)
    await pick(app, out)
    await menu(page, 'Print or Export')
    await page.getByLabel(label, { exact: true }).check()
    await page.getByRole('button', { name: 'Export' }).click()
    await expect(page.locator('dialog')).toHaveCount(0)
    expect(readFileSync(out, 'utf8').startsWith(magic), label).toBe(true)
  }
})

test('PDF pages match the page count', async ({ page, app, dir }) => {
  await load(page, [chapter('a', [prose(1500)]), chapter('b', [prose(300, 4)])])
  const pages = Number((await page.locator('.stat b').nth(1).textContent())!)
  const out = join(dir, 'out.pdf')
  await pick(app, out)
  await menu(page, 'Print or Export')
  await page.getByLabel('PDF').check()
  await page.getByRole('button', { name: 'Export' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  expect(readFileSync(out, 'latin1').match(/\/Type\s*\/Page\b(?!s)/g)).toHaveLength(pages)
})

test('no network request gets out', async ({ page, app }) => {
  const fromPage = await page.evaluate(() => fetch('https://example.com').then(() => 'reached', () => 'blocked'))
  expect(fromPage).toBe('blocked')
  const fromSession = await app.evaluate(({ session }) => session.defaultSession.fetch('https://example.com').then(() => 'reached', () => 'blocked'))
  expect(fromSession).toBe('blocked')
})
