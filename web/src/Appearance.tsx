import { useEffect, useState } from 'react'
import { Seg } from './Seg.tsx'

type Theme = 'light' | 'dark'

const dark = () => matchMedia('(prefers-color-scheme: dark)')
/** The theme picked here, or the device's until one is picked. `public/theme.js` applies it on load. */
const current = (): Theme => {
  const { classList } = document.documentElement
  return classList.contains('dark') ? 'dark' : classList.contains('light') ? 'light' : dark().matches ? 'dark' : 'light'
}

export function Appearance() {
  const [theme, setTheme] = useState<Theme>(current)
  useEffect(() => {
    const device = dark()
    const follow = () => setTheme(current())
    device.addEventListener('change', follow)
    return () => device.removeEventListener('change', follow)
  }, [])
  const pick = (next: Theme) => {
    document.documentElement.classList.remove('light', 'dark')
    document.documentElement.classList.add(next)
    try { localStorage.setItem('theme', next) } catch {}
    setTheme(next)
  }
  return (
    <div className="appearance">
      <h3 id="appearance">Appearance</h3>
      <Seg aria-labelledby="appearance" value={theme} pick={pick} options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
    </div>
  )
}
