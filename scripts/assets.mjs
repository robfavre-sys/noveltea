// Prepares app copies of the artwork in assets/. The originals are never changed.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import pngToIco from 'png-to-ico'
import sharp from 'sharp'

const FRAME = /<rect x="0\.5" y="0\.5" width="499" height="499" stroke="black"\/>\s*/
await mkdir('src/renderer/assets/icons', { recursive: true })
await mkdir('build', { recursive: true })
for (const file of await readdir('assets')) {
  if (!file.endsWith('.svg')) continue
  const svg = (await readFile(`assets/${file}`, 'utf8')).replace(FRAME, '')
  if (file === 'noveltea logo.svg') {
    const cropped = svg.replace('width="500" height="500" viewBox="0 0 500 500"', 'width="1024" height="1024" viewBox="40 40 440 440"')
    const sizes = [16, 24, 32, 48, 64, 128, 256]
    const pngs = await Promise.all(sizes.map((s) => sharp(Buffer.from(cropped)).resize(s, s).png().toBuffer()))
    await writeFile('build/icon.ico', await pngToIco(pngs))
  } else await writeFile(`src/renderer/assets/icons/${file}`, svg)
}
