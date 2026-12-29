import { chapter, expect, load, menu, test, texts } from './app'

const cards = (page: import('@playwright/test').Page) => page.locator('.card')
const three = [chapter('a', ['A']), chapter('b', ['B']), chapter('c', ['C'])]

test('panel toggles, highlights and navigates', async ({ page }) => {
  await load(page, three)
  await cards(page).nth(2).getByText('Chapter 3').click()
  await expect(cards(page).nth(2)).toHaveClass(/active/)
  await page.keyboard.press('F1')
  await expect(cards(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Expand chapters' }).click()
  await expect(cards(page)).toHaveCount(3)
})

test('adds chapters at the end and between cards', async ({ page }) => {
  await load(page, three)
  await page.getByRole('button', { name: 'New chapter' }).click()
  await page.keyboard.type('D')
  await page.locator('[data-gap="1"]').dblclick()
  await page.keyboard.type('X')
  expect(await texts(page)).toEqual([['A'], ['X'], ['B'], ['C'], ['D']])
})

test('drags a card to a new place and undoes it', async ({ page }) => {
  await load(page, three)
  const from = (await page.getByRole('button', { name: 'Move Chapter 1' }).boundingBox())!
  const to = (await cards(page).nth(2).boundingBox())!
  await page.mouse.move(from.x + 8, from.y + 8)
  await page.mouse.down()
  await page.mouse.move(to.x + 100, to.y + to.height - 4, { steps: 6 })
  await expect(page.locator('.landing')).toHaveCount(1)
  await page.mouse.up()
  expect(await texts(page)).toEqual([['B'], ['C'], ['A']])
  await page.evaluate(() => window.editor.focus())
  await page.keyboard.press('Control+z')
  expect(await texts(page)).toEqual([['A'], ['B'], ['C']])
})

test('names and notes', async ({ page }) => {
  await load(page, three, 'numbered')
  await menu(page, 'Project settings')
  await page.getByLabel('Named', { exact: true }).check()
  await page.keyboard.press('Escape')
  await cards(page).nth(1).getByLabel('Chapter name').fill('The Storm')
  await expect(page.locator('.chapter-title')).toHaveText(['Chapter 1', 'The Storm', 'Chapter 3'])
  await cards(page).nth(1).getByRole('textbox', { name: /Notes/ }).fill('Rain here')
  expect(await page.evaluate(() => window.editor.doc.content[1].attrs)).toMatchObject({ title: 'The Storm', notes: 'Rain here' })
  await expect(page.locator('.ProseMirror')).not.toContainText('Rain here')
})

test('deletes with confirmation and restores with undo', async ({ page }) => {
  await load(page, three)
  await cards(page).nth(1).click({ button: 'right', position: { x: 60, y: 12 } })
  await page.getByRole('button', { name: 'Delete chapter' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  expect(await texts(page)).toEqual([['A'], ['C']])
  await page.evaluate(() => window.editor.focus())
  await page.keyboard.press('Control+z')
  expect(await texts(page)).toEqual([['A'], ['B'], ['C']])
})

test('prologue and epilogue keep their text when turned off', async ({ page }) => {
  await load(page, three)
  await menu(page, 'Project settings')
  await page.getByRole('checkbox', { name: 'Prologue' }).check()
  await page.getByRole('checkbox', { name: 'Epilogue' }).check()
  await page.keyboard.press('Escape')
  await expect(page.locator('.chapter-title')).toHaveText(['Prologue', 'Chapter 1', 'Chapter 2', 'Chapter 3', 'Epilogue'])
  await page.evaluate(() => window.editor.goToChapter(0))
  await page.keyboard.type('Before')
  await page.getByRole('button', { name: 'New chapter' }).click()
  await expect(page.locator('.chapter-title').last()).toHaveText('Epilogue')
  await menu(page, 'Project settings')
  await page.getByRole('checkbox', { name: 'Prologue' }).uncheck()
  expect((await texts(page)).flat()).not.toContain('Before')
  await page.getByRole('checkbox', { name: 'Prologue' }).check()
  expect((await texts(page))[0]).toEqual(['Before'])
})
