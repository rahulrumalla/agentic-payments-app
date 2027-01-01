// The picture of where money goes: your wallet, your guardrails, the agent and who it pays.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AGENT, REVIEWS, SHOP, money } from '../../shared/shop.ts'
import { Art } from './art.tsx'
import { Robot } from './Thought.tsx'

export type Seller = 'rev' | 'shop' | 'eve' | 'bad'
export type Flight = { to: Seller; cents: number }
type Props = {
  /** A payment that is being made and has no answer yet. */
  flight: Flight | null
  /** How many payments have been confirmed, and the newest. The coin only arrives once one is. */
  paid: number
  last: Flight | null
  test: 'asking' | 'refused' | null
  balance: string | null
  budget: number
  earned: boolean
  mood: string
}

const OUT = 'cubic-bezier(.23,1,.32,1)'
/** How far along the line a coin waits for the answer. */
const HOLD = 0.86
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
type Point = [number, number]
const put = ([x, y]: Point, scale = 1) => `translate(${x}px,${y}px) translate(-50%,-50%) scale(${scale})`

export function Stage({ flight, paid, last, test, balance, budget, earned, mood }: Props) {
  const map = useRef<HTMLDivElement>(null)
  const layer = useRef<SVGGElement>(null)
  const coin = useRef<HTMLDivElement>(null)
  const ticket = useRef<HTMLDivElement>(null)
  const [paths, setPaths] = useState<string[]>([])
  const seen = useRef(paid)
  const flying = useRef<{ key: string; line: SVGPathElement; big: number; running: Animation[] } | null>(null)
  const tested = test !== null
  const sellers: Seller[] = tested ? ['bad'] : ['rev', 'shop']

  const at = (name: string): Point => {
    const box = map.current!.getBoundingClientRect()
    const r = map.current!.querySelector(`[data-n="${name}"] .pic`)!.getBoundingClientRect()
    return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]
  }
  const route = (to: Seller) => {
    const [w, g, e] = [at('wallet'), at('gate'), at('eve')]
    if (to === 'eve') return `M${w}L${g}L${e}`
    const s = at(to)
    const mid = (e[0] + s[0]) / 2
    return `M${w}L${g}L${e}C${mid} ${e[1]} ${mid} ${s[1]} ${s}`
  }

  useLayoutEffect(() => {
    const draw = () => setPaths(sellers.map(route))
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(map.current!)
    return () => watch.disconnect()
  }, [tested])

  const clear = () => {
    flying.current?.running.forEach((a) => a.cancel())
    flying.current = null
    layer.current?.replaceChildren()
  }
  /** Sends the coin along the line from `from` to `to`, turning the line gold behind it. */
  const ride = (line: SVGPathElement, big: number, from: number, to: number, duration: number, delay = 0) => {
    const total = line.getTotalLength()
    const steps = Array.from({ length: 25 }, (_, i) => { const t = i / 24; return from + (to - from) * (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2) })
    const timing: KeyframeAnimationOptions = { duration, delay, fill: 'both' }
    return [
      line.animate(steps.map((s) => ({ strokeDashoffset: 100 - 100 * s })), timing),
      coin.current!.animate(steps.map((s) => { const q = line.getPointAtLength(total * s); return { transform: put([q.x, q.y], big), opacity: s === 0 ? 0 : 1 } }), timing),
    ]
  }
  const start = ({ to, cents }: Flight, delay: number) => {
    clear()
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.setAttribute('d', route(to))
    line.setAttribute('pathLength', '100')
    line.setAttribute('class', 'gold')
    layer.current!.append(line)
    coin.current!.textContent = money(cents)
    return { line, big: cents > 1000 ? 1.3 : 1, running: [] as Animation[], key: `${to}${cents}`, delay }
  }
  const land = ({ to }: Flight) => {
    const now = flying.current!
    const done = ride(now.line, now.big, HOLD, 1, 350)
    now.running.forEach((a) => a.cancel())
    now.running = done
    void done[1].finished.then(() => {
      const end = at(to === 'eve' ? 'eve' : to)
      const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
      for (const [k, v] of Object.entries({ cx: end[0], cy: end[1], r: 26, class: 'landed' })) ring.setAttribute(k, String(v))
      ring.style.transformOrigin = `${end[0]}px ${end[1]}px`
      layer.current!.append(ring)
      ring.animate([{ transform: 'scale(.7)', opacity: 0.9 }, { transform: 'scale(1.9)', opacity: 0 }], { duration: 650, easing: OUT, fill: 'both' })
      now.running.push(coin.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 150, fill: 'forwards' }), now.line.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 900, delay: 300, fill: 'forwards' }))
    }, () => {})
  }

  useEffect(() => {
    const arrived = paid > seen.current
    seen.current = paid
    if (still() || !map.current) return
    if (arrived && last) {
      // A tip has no waiting stage, so its coin makes the whole trip at once.
      if (flying.current?.key !== `${last.to}${last.cents}`) flying.current = start(last, 0)
      land(last)
    }
    if (!flight) { if (!arrived) clear(); return }
    // The last coin lands before the next one is asked for.
    const timer = setTimeout(() => {
      // Eve asks, the guardrails look, and only then does money leave the wallet.
      const next = start(flight, 1300)
      const [e, g] = [at('eve'), at('gate')]
      ticket.current!.textContent = `${money(flight.cents)} to ${flight.to === 'rev' ? REVIEWS : flight.to === 'shop' ? SHOP : AGENT}`
      next.running = [ticket.current!.animate([{ opacity: 0, transform: put([e[0], e[1] - 10], 0.9) }, { opacity: 1, transform: put([e[0], e[1] - 48]), offset: 0.3 }, { opacity: 1, transform: put([g[0], g[1] - 50]), offset: 0.85 }, { opacity: 0, transform: put([g[0], g[1] - 30], 0.9) }], { duration: 1500, easing: 'ease-in-out', fill: 'both' }), ...ride(next.line, next.big, 0, HOLD, 1500, 1300)]
      flying.current = next
    }, arrived ? 1100 : 0)
    return () => clearTimeout(timer)
  }, [flight ? `${flight.to}${flight.cents}` : '', paid])

  useEffect(() => {
    if (test !== 'refused' || still()) return
    const [e, g] = [at('eve'), at('gate')]
    const bounce = ticket.current!
    bounce.textContent = '$5 to Bargain Barn'
    bounce.animate([{ opacity: 0, transform: put([e[0], e[1] - 40]) }, { opacity: 1, transform: put([g[0] + 40, g[1] - 48]), offset: 0.5 }, { opacity: 1, transform: `${put([g[0] + 90, g[1] - 60])} rotate(8deg)`, offset: 0.75 }, { opacity: 0, transform: `${put([g[0] + 100, g[1] - 10])} rotate(16deg)` }], { duration: 1400, easing: OUT, fill: 'both' })
  }, [test])
  useEffect(() => clear, [])

  const shield = test === 'refused' ? 'held' : flight ? 'ok' : ''
  const dim = (node: Seller) => (flight && flight.to !== node && flight.to !== 'eve' ? 'dim' : '')
  return (
    <div className={`map ${flight ? 'paying' : ''}`} ref={map} aria-hidden="true">
      <svg className="wires">
        {paths.map((d) => <path key={d} className="rail" d={d} />)}
        <g ref={layer} />
      </svg>
      <div className="node n-wallet" data-n="wallet"><span className="pic"><Art k="wallet" /></span><b>Your wallet</b><small>{balance ?? 'Test money'}</small></div>
      <div className="node n-gate" data-n="gate">
        <svg className={`shield pic ${shield}`} viewBox="0 0 58 66"><path className="s" d="M29 3l24 9v19c0 17-11 27-24 32C16 58 5 48 5 31V12z" /><path className="c" pathLength="1" d="M18 33l8 8 15-17" /><path className="x" d="M17 33h24" /></svg>
        <b>Guardrails</b><small>Up to {money(budget)}</small>
      </div>
      <div className="node n-eve" data-n="eve"><span className={`pic face ${mood}`}><Robot /></span><b>{AGENT}</b><small>{earned ? 'Earned $0.50' : 'Fee $0.50'}</small></div>
      {tested ? (
        <div className="node n-bad" data-n="bad"><span className="pic"><Art k="store" /></span><b>Bargain Barn</b><small>A stranger</small></div>
      ) : (
        <>
          <div className={`node n-rev ${dim('rev')}`} data-n="rev"><span className="pic"><Art k="reviews" /></span><b>{REVIEWS}</b></div>
          <div className={`node n-shop ${dim('shop')}`} data-n="shop"><span className="pic"><Art k="store" /></span><b>{SHOP}</b></div>
        </>
      )}
      <div className="ticket" ref={ticket} /><div className="coin" ref={coin} />
    </div>
  )
}
