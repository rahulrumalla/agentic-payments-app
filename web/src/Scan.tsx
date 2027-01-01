import { useEffect, useState, type CSSProperties } from 'react'
import { CATALOG, type Product } from '../../shared/catalog.ts'
import { likesText, money, type Reviewed, type Search } from '../../shared/shop.ts'
import { Art, Stars } from './art.tsx'

/** How long each round of narrowing stays on screen. */
const ROUND = 1800
/** How long the whole search takes to watch, once the shop has answered. */
export const SCAN_MS = ROUND * 3 + 2800

const count = (n: number) => n.toLocaleString('en-US')
const spread = (from: Product[], n: number, by: number) => Array.from({ length: Math.min(n, from.length) }, (_, i) => from[(i * by) % from.length])
/** The second of a kind is drawn the other way round, so the two can be told apart. */
export const isAlt = (list: Product[], i: number) => list.slice(0, i).some((p) => p.category === list[i].category)

/** The shop's search: a shelf of everything that empties as it narrows, then the few that are left. */
export function Scan({ found, likes }: { found: Search; likes: readonly string[] }) {
  const [round, setRound] = useState(0)
  useEffect(() => {
    const timers = [1, 2, 3].map((n) => setTimeout(() => setRound(n), ROUND * n - 300))
    return () => timers.forEach(clearTimeout)
  }, [found])
  if (round === 3) return <Six items={found.shortlist} />

  // Each present on the shelf remembers how many rounds it lasts.
  const chosen = new Set(found.shortlist.map((p) => p.id))
  const other = CATALOG.filter((p) => !likes.includes(p.category))
  const liked = CATALOG.filter((p) => likes.includes(p.category) && !chosen.has(p.id))
  const shelf = [...spread(other, 10, 97).map((p) => ({ p, lasts: 0 })), ...spread(liked, 8, 31).map((p, i) => ({ p, lasts: i < 4 ? 1 : 2 })), ...found.shortlist.map((p) => ({ p, lasts: 3 }))]
  const mixed = shelf.map((item, i) => ({ item, at: (i * 7) % shelf.length })).sort((a, b) => a.at - b.at).map((x) => x.item)
  const [n, what] = [[found.total, 'presents in the shop'], [found.matched, `for ${likesText(likes)}`], [found.inRange, `between ${money(found.low)} and ${money(found.high)}`]][round] as [number, string]
  return (
    <>
      <div className="count"><b>{count(n)}</b><span>{what}</span></div>
      <div className="shelf many" aria-hidden="true">
        {mixed.map(({ p, lasts }, i) => <div key={p.id} className={`t ${lasts < round ? 'out' : ''}`}><Art k={p.category} alt={i % 2 === 0} /></div>)}
      </div>
    </>
  )
}

/** The shortlist as pictures, with ratings once they are paid for. */
export function Six({ items, pick, revealing }: { items: (Product | Reviewed)[]; pick?: string; revealing?: boolean }) {
  return (
    <ul className="six">
      {items.map((p, i) => (
        <li key={p.id} className={`${pick ? (p.id === pick ? 'pick' : 'rest') : ''} ${revealing ? 'revealing' : ''}`} style={{ '--i': i } as CSSProperties}>
          <Art k={p.category} alt={isAlt(items, i)} />
          <div><b>{p.name}</b><span>{money(p.price)}</span><span className="sc">{'score' in p && <Stars score={p.score} />}</span></div>
        </li>
      ))}
    </ul>
  )
}
