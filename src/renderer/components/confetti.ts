const COLORS = ['#4a5480', '#e0a458', '#c8553d', '#6a994e', '#8f9bd1']

/** A short shower falling from the goal meter. */
export function burst(from: DOMRect): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const canvas = document.createElement('canvas')
  canvas.className = 'confetti'
  canvas.width = innerWidth
  canvas.height = innerHeight
  document.body.append(canvas)
  const ctx = canvas.getContext('2d')!
  const bits = Array.from({ length: 90 }, (_, i) => ({
    x: from.left + Math.random() * from.width, y: from.bottom, vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 3.5,
    spin: Math.random() * 6, turn: (Math.random() - 0.5) * 0.3, w: 5 + Math.random() * 4, color: COLORS[i % COLORS.length]
  }))
  const start = performance.now()
  const frame = (now: number) => {
    const t = (now - start) / 2400
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (t >= 1) return canvas.remove()
    ctx.globalAlpha = Math.min(1, 3 * (1 - t))
    for (const b of bits) {
      b.x += b.vx
      b.y += b.vy += 0.09
      b.vx *= 0.99
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate((b.spin += b.turn))
      ctx.fillStyle = b.color
      ctx.fillRect(-b.w / 2, -b.w / 4, b.w, b.w / 2)
      ctx.restore()
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
