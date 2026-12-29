import { chapter, expect, load, prose, test, text, texts } from './app'

const head = (page: import('@playwright/test').Page) => page.evaluate(() => window.editor.state.selection.head)
const LONG = prose(900)

test('types, formats and splits paragraphs', async ({ page }) => {
  await page.keyboard.type('Plain ')
  for (const [key, word] of [['b', 'bold'], ['i', 'italic'], ['u', 'under']]) {
    await page.keyboard.press(`Control+${key}`)
    await page.keyboard.type(word)
    await page.keyboard.press(`Control+${key}`)
  }
  await page.keyboard.press('Enter')
  await page.keyboard.type('Next')
  expect(await text(page)).toBe('Plain bolditalicunder\nNext')
  const runs = await page.evaluate(() => window.editor.doc.content[0].content[0].content!.map((r) => [r.text, r.marks?.[0].type]))
  expect(runs).toEqual([['Plain ', undefined], ['bold', 'bold'], ['italic', 'italic'], ['under', 'underline']])
  expect(await page.evaluate(() => getComputedStyle(document.querySelectorAll('.ProseMirror p')[1]).textIndent)).not.toBe('0px')
})

test('typing through many lines keeps every character in order', async ({ page }) => {
  const words = prose(160)
  await page.keyboard.type(words)
  expect(await text(page)).toBe(words)
  expect(await page.locator('.ProseMirror p br').count()).toBeGreaterThan(8)
})

test('backspace works across line and page breaks', async ({ page }) => {
  await load(page, [chapter('a', [LONG])])
  const at = await page.evaluate(() => {
    const e = window.editor
    const starts = [...document.querySelectorAll('.ProseMirror p > br, .ProseMirror p > .page-break')].map((b) => e.view.posAtDOM(b.nextSibling!, 0))
    const isPage = [...document.querySelectorAll('.ProseMirror p > br, .ProseMirror p > .page-break')].findIndex((b) => b.tagName === 'DIV')
    return [starts[2], starts[isPage]]
  })
  let expected = LONG
  for (const pos of at.reverse()) {
    await page.evaluate((p) => window.editor.view.dispatch(window.editor.state.tr.setSelection((window.editor.state.selection.constructor as any).create(window.editor.state.doc, p))), pos)
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace')
    expected = expected.slice(0, pos - 2 - 3) + expected.slice(pos - 2)
    expect(await text(page)).toBe(expected)
  }
})

test('home, end and arrows follow the lines on screen', async ({ page }) => {
  await load(page, [chapter('a', [LONG])])
  const y = () => page.evaluate(() => window.editor.view.coordsAtPos(window.editor.state.selection.head, 1).top)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  const row = await y()
  await page.keyboard.press('End')
  expect(Math.abs((await y()) - row)).toBeLessThan(3)
  const end = await head(page)
  await page.keyboard.press('ArrowRight')
  expect(await y()).toBeGreaterThan(row + 10)
  await page.keyboard.press('ArrowLeft')
  expect(await head(page)).toBe(end)
  await page.keyboard.press('Home')
  expect(Math.abs((await y()) - row)).toBeLessThan(3)
  await page.keyboard.press('Shift+End')
  expect(await page.evaluate(() => window.editor.state.selection.to - window.editor.state.selection.from)).toBeGreaterThan(30)
})

test('clicking past the end of a line keeps the caret on it', async ({ page }) => {
  await load(page, [chapter('a', [LONG])])
  const line = await page.evaluate(() => {
    const br = document.querySelectorAll('.ProseMirror p > br')[1]
    const r = document.createRange()
    r.selectNodeContents(br.previousSibling!)
    const b = r.getBoundingClientRect()
    return { x: b.right + 30, y: b.top + b.height / 2, top: b.top }
  })
  await page.mouse.click(line.x, line.y)
  await page.waitForTimeout(80)
  expect(Math.abs((await page.evaluate(() => window.editor.view.coordsAtPos(window.editor.state.selection.head, 1).top)) - line.top)).toBeLessThan(6)
})

test('page up and down cross chapters and return', async ({ page }) => {
  await load(page, [chapter('a', [prose(400)]), chapter('b', ['Short.']), chapter('c', [prose(400, 5)])])
  const start = await head(page)
  const active = () => page.evaluate(() => window.editor.activeChapter())
  await page.keyboard.press('PageDown')
  expect(await active()).toBe(0)
  await page.keyboard.press('PageDown')
  expect(await active()).toBe(1)
  await page.keyboard.press('PageDown')
  expect(await active()).toBe(2)
  for (let i = 0; i < 3; i++) await page.keyboard.press('PageUp')
  expect(await head(page)).toBe(start)
})

test('undo stops after 20 edits', async ({ page }) => {
  await load(page, [chapter('a', [''])])
  for (let i = 0; i < 25; i++) {
    await page.keyboard.type('x')
    await page.keyboard.press('Enter')
  }
  for (let i = 0; i < 60; i++) await page.keyboard.press('Control+z')
  const left = (await texts(page))[0].length
  expect(left).toBeGreaterThan(1)
  for (let i = 0; i < 60; i++) await page.keyboard.press('Control+y')
  expect((await texts(page))[0]).toHaveLength(26)
})

test('deleting and typing over a selection across chapters stays valid', async ({ page }) => {
  await load(page, [chapter('a', ['One two.']), chapter('b', ['Middle.']), chapter('c', ['Three four.'])])
  const before = await texts(page)
  await page.keyboard.press('Control+Home')
  await page.keyboard.press('Control+ArrowRight')
  await page.keyboard.press('Control+Shift+End')
  await page.keyboard.type('Z')
  await page.evaluate(() => window.editor.state.doc.check())
  expect((await texts(page)).flat().join('|')).toBe('One Z')
  await page.keyboard.press('Control+z')
  expect(await texts(page)).toEqual(before)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Backspace')
  expect((await texts(page)).flat().join('')).toBe('')
  await page.keyboard.type('Again')
  expect((await texts(page)).flat().join('')).toBe('Again')
})

test('backspace at a chapter start leaves the chapters alone', async ({ page }) => {
  await load(page, [chapter('a', ['One']), chapter('b', ['Two'])])
  await page.evaluate(() => window.editor.goToChapter(1))
  await page.keyboard.press('Backspace')
  expect(await texts(page)).toEqual([['One'], ['Two']])
})

test('pasting from Word keeps only simple formatting', async ({ page }) => {
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.setData('text/html', '<html><body><h1 style="color:red">Title</h1><p class="MsoNormal" style="font-size:40pt"><b>Bold</b> <i>it</i> <a href="http://x.y">link</a><img src="http://x.y/z.png"></p><table><tr><td><p>Cell</p></td></tr></table></body></html>')
    window.editor.view.dom.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  expect(await texts(page)).toEqual([['Title', 'Bold it link', 'Cell']])
  expect(await page.locator('.ProseMirror img:not(.ProseMirror-separator), .ProseMirror a').count()).toBe(0)
})

test('copy, cut and paste through the clipboard', async ({ page, app }) => {
  const kept = await app.evaluate(({ clipboard }) => clipboard.readText())
  await load(page, [chapter('a', ['Alpha beta'])])
  await page.keyboard.press('Control+Shift+ArrowRight')
  await page.keyboard.press('Control+x')
  expect(await text(page)).toBe('beta')
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Control+v')
  await expect.poll(() => text(page)).toBe('betaAlpha ')
  await page.keyboard.press('F3')
  await page.getByRole('button', { name: 'Paste' }).click()
  await expect.poll(() => text(page)).toBe('betaAlpha Alpha ')
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), kept)
})

test('page count and line breaks match in every font and size', async ({ page }) => {
  await load(page, [chapter('a', [prose(500), 'Short.', prose(300, 9)]), chapter('b', [prose(700, 3)])])
  const seen = new Set<string>()
  const wrapped: string[] = []
  for (const font of ['Times New Roman', 'Arial', 'Courier'])
    for (const size of ['Standard', 'Large', 'Extra Large']) {
      await page.getByRole('button', { name: 'Menu', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Project settings' }).click()
      await page.getByLabel(font, { exact: true }).check()
      await page.getByLabel(size, { exact: true }).check()
      await page.keyboard.press('Escape')
      seen.add(await page.evaluate(() => [document.querySelectorAll('.stat')[1].textContent, document.querySelectorAll('.page-break').length, document.querySelectorAll('.ProseMirror br').length].join()))
      const extra = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ProseMirror p')].some((p) => {
        const lh = parseFloat(getComputedStyle(p).lineHeight)
        const breaks = [...p.querySelectorAll<HTMLElement>('.page-break')]
        const lines = p.querySelectorAll('br:not(.ProseMirror-trailingBreak)').length + breaks.length + 1
        return p.offsetHeight - breaks.reduce((h, b) => h + b.offsetHeight, 0) > (lines + 0.5) * lh
      }))
      if (extra) wrapped.push(`${font} ${size}`)
    }
  expect(seen.size).toBe(1)
  expect(wrapped).toEqual([])
})

test('spelling marks, suggestions and ignore', async ({ page }) => {
  await page.keyboard.type('The harbr and Zorblax slept. ')
  await expect(page.locator('.misspelled')).toHaveText(['harbr', 'Zorblax'])
  await page.locator('.misspelled').first().click()
  await page.getByRole('button', { name: 'harbor', exact: true }).click()
  expect(await text(page)).toBe('The harbor and Zorblax slept. ')
  await page.locator('.misspelled').click()
  await page.getByRole('button', { name: 'Ignore' }).click()
  await expect(page.locator('.misspelled')).toHaveCount(0)
})

test('finds and replaces', async ({ page }) => {
  await load(page, [chapter('a', ['Cat and cat.', 'It\u2019s a cat']), chapter('b', ['CAT'])])
  await page.keyboard.press('Control+f')
  await page.getByLabel('Find', { exact: true }).fill('cat')
  await expect(page.locator('.count')).toHaveText('1 of 4')
  await page.getByLabel('Match case').check()
  await expect(page.locator('.count')).toHaveText(/of 2/)
  await page.getByLabel('Replace', { exact: true }).fill('dog')
  await page.getByRole('button', { name: 'Replace all' }).click()
  expect(await text(page)).toBe('Cat and dog.\nIt\u2019s a dog\n===\nCAT')
  await page.getByLabel('Find', { exact: true }).fill("it's")
  await page.getByLabel('Match case').uncheck()
  await expect(page.locator('.count')).toHaveText('1 of 1')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('search')).toHaveCount(0)
})

test('jumping to a far chapter lands on its title', async ({ page }) => {
  await load(page, Array.from({ length: 15 }, (_, i) => chapter(`c${i}`, [prose(1200, i + 1), 'Short.', prose(500, i + 40)])))
  const height = await page.evaluate(() => document.querySelector('.scroller')!.scrollHeight)
  await page.locator('.card').nth(11).getByText('Chapter 12').click()
  await page.waitForTimeout(300)
  const gap = await page.evaluate(() => {
    const title = [...document.querySelectorAll('.chapter-title')].find((t) => t.textContent === 'Chapter 12')!
    return title.getBoundingClientRect().top - document.querySelector('.scroller')!.getBoundingClientRect().top
  })
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThan(150)
  // Real chapter heights match the estimates, so the scrollbar does not jump.
  expect(Math.abs((await page.evaluate(() => document.querySelector('.scroller')!.scrollHeight)) - height)).toBeLessThan(height * 0.002)
  await page.keyboard.type('Here ')
  expect((await texts(page))[11][0].startsWith('Here ')).toBe(true)
})

test('typing the instant a project opens keeps letters in order', async ({ page }) => {
  for (let i = 0; i < 60; i++) {
    await page.evaluate(() => (document.activeElement as HTMLElement).blur())
    await load(page, [chapter(`c${i}`, [''])])
    if (i % 3) await page.waitForTimeout((i * 7) % 40)
    await page.keyboard.type('Plain')
    expect(await text(page)).toBe('Plain')
  }
})
