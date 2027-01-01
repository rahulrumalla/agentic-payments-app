/** Counts events per key in fixed windows. In memory, because the app runs as one process. */
export function createLimiter(max: number, windowMs: number) {
  const windows = new Map<string, { count: number; resetAt: number }>()
  return (key: string, now = Date.now()) => {
    if (windows.size > 10_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k)
    let current = windows.get(key)
    if (!current || current.resetAt <= now) windows.set(key, (current = { count: 0, resetAt: now + windowMs }))
    return ++current.count <= max
  }
}
