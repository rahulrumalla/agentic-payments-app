import { useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

const dark = () => matchMedia('(prefers-color-scheme: dark)')
/** The theme picked here, or the device's until one is picked. `public/theme.js` applies it on load. */
const current = () => (document.documentElement.dataset.theme as Theme | undefined) ?? (dark().matches ? 'dark' : 'light')

export function Appearance() {
  const [theme, setTheme] = useState<Theme>(current)
  useEffect(() => {
    const device = dark()
    const follow = () => setTheme(current())
    device.addEventListener('change', follow)
    return () => device.removeEventListener('change', follow)
  }, [])
  const pick = (next: Theme) => {
    document.documentElement.dataset.theme = next
    try { localStorage.setItem('theme', next) } catch {}
    setTheme(next)
  }
  return (
    <div className="appearance">
      <h3 id="appearance">Appearance</h3>
      <div className="seg" role="group" aria-labelledby="appearance">
        {(['light', 'dark'] as const).map((t) => <button key={t} aria-pressed={theme === t} onClick={() => pick(t)}>{t === 'light' ? 'Light' : 'Dark'}</button>)}
      </div>
    </div>
  )
}
