/** One visitor usually holds a whole IPv6 /64, so all of it counts as one. IPv4 stays as it is. */
export function visitorKey(address: string) {
  // An IPv4 address written the IPv6 way.
  const plain = address.replace(/^::ffff:(?=\d+\.)/i, '')
  if (!plain.includes(':')) return plain
  const [head, tail] = plain.split('%')[0].split('::')
  const groups = head ? head.split(':') : []
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : []
    groups.push(...Array<string>(Math.max(0, 8 - groups.length - end.length)).fill('0'), ...end)
  }
  return `${groups.slice(0, 4).map((group) => (parseInt(group, 16) || 0).toString(16)).join(':')}::/64`
}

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
