import { chapter, load, menu, prose, test } from './app'

// Screenshots for checking by eye. They land in .tmp/look.
test('screens', async ({ page, app }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1024))
  const doc = { type: 'doc' as const, content: Array.from({ length: 6 }, (_, c) => chapter(`c${c}`, Array.from({ length: 14 }, (_, p) => (p % 4 === 1 ? '\u201cWhere are you going?\u201d she asked.' : prose(70, c * 50 + p + 1))))) }
  await page.evaluate((d) => window.editor.load(d, 'writing', 'numbered', []), doc)
  const snap = (name: string) => page.screenshot({ path: `.tmp/look/${name}.png` })
  await page.keyboard.type('A helo wrld. ')
  await page.keyboard.press('F4')
  await page.getByRole('button', { name: 'Set goal' }).waitFor()
  await snap('goal')
  await page.getByRole('button', { name: 'Set goal' }).click()
  await page.evaluate(() => { document.querySelector('.scroller')!.scrollTop = 1500 })
  await page.keyboard.press('F3')
  await page.waitForTimeout(500)
  await snap('standard')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('menuitemradio', { name: 'Dark' }).click()
  await snap('dark-menu')
  await page.getByRole('menuitemradio', { name: 'Reduced blue light' }).click()
  await page.getByRole('menuitem', { name: 'Project settings' }).click()
  await snap('reduced-settings')
})

test('editing and narrow screens', async ({ page, app }) => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1000, 700))
  await load(page, [chapter('a', [prose(300)]), chapter('b', [prose(200, 3)])], 'named')
  await menu(page, 'Reduced blue light')
  await menu(page, 'Editing')
  await page.locator('.ProseMirror p').first().dblclick({ position: { x: 120, y: 12 } })
  await page.getByRole('button', { name: 'Comment', exact: true }).click()
  await page.getByRole('textbox', { name: 'Comment', exact: true }).fill('Too slow here?')
  await page.screenshot({ path: '.tmp/look/editing-narrow.png' })
})
