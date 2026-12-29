import { chapter, expect, prose, test } from './app'

test('typing stays fast in a 120,000-word manuscript', async ({ page }) => {
  const doc = { type: 'doc' as const, content: Array.from({ length: 40 }, (_, c) => chapter(`c${c}`, Array.from({ length: 60 }, (_, p) => prose(50, c * 100 + p + 1)))) }
  const loaded = await page.evaluate(async (doc) => {
    const t = performance.now()
    window.editor.load(doc, 'writing', 'numbered', [])
    document.body.offsetHeight
    return performance.now() - t
  }, doc)
  await page.waitForTimeout(1500)
  const times = await page.evaluate(async () => {
    const e = window.editor
    const out: number[] = []
    e.goToChapter(20)
    for (let i = 0; i < 120; i++) {
      const t = performance.now()
      e.view.dispatch(e.state.tr.insertText('word '[i % 5]).scrollIntoView())
      document.body.offsetHeight
      out.push(performance.now() - t)
      if (i % 10 === 0) await new Promise((r) => requestAnimationFrame(r))
    }
    return out.sort((a, b) => a - b)
  })
  // Real key presses, from the key event to the end of the frame that shows them.
  await page.evaluate(() => {
    const w = window as unknown as { real: number[] }
    w.real = []
    window.addEventListener('keydown', () => {
      const t = performance.now()
      requestAnimationFrame(() => {
        const c = new MessageChannel()
        c.port1.onmessage = () => w.real.push(performance.now() - t)
        c.port2.postMessage(0)
      })
    }, true)
  })
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('x')
    await page.waitForTimeout(25)
  }
  const real = await page.evaluate(() => (window as unknown as { real: number[] }).real)
  real.sort((a, b) => a - b)
  console.log(`load ${loaded | 0} ms, edit median ${times[60].toFixed(1)}, p95 ${times[114].toFixed(1)}, max ${times[119].toFixed(1)}; key to frame median ${real[real.length >> 1]}, max ${real.at(-1)}`)
  expect(times[114]).toBeLessThan(50)
  expect(real[real.length >> 1]).toBeLessThan(50)
})
