const clamp = (n: number) => Math.min(1, Math.max(0, n))

export const wordProgress = (start: number, now: number, target: number) => clamp((now - start) / target)
export const timeProgress = (startedAt: number, duration: number, now: number) => clamp((now - startedAt) / duration)

export function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor(s / 60) % 60
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}
