import { useState } from 'react'
import { BUDGETS, money } from '../../shared/shop.ts'
import { Icon, type IconName } from './icons.tsx'
import type { Settings } from './useAgent.ts'

export type Spend = Pick<Settings, 'budget' | 'askAbove'>
export const DEFAULTS: Spend = { budget: 10000, askAbove: 0 }
const KEY = 'guardrails'
const amount = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0

/** The visitor's own defaults, kept in this browser. */
export function loadDefaults(): Spend {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Spend> | null
    if (saved && BUDGETS.includes(saved.budget!) && (saved.askAbove === null || amount(saved.askAbove))) return { budget: saved.budget!, askAbove: saved.askAbove === null ? null : Math.min(saved.askAbove!, saved.budget!) }
  } catch { /* Fall back to the app's own. */ }
  return DEFAULTS
}
/** Remembered as they are changed, for the next visit. */
export const save = (spend: Spend) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(spend))
  } catch { /* Without storage, the settings last for this visit. */ }
}

function Seg<T extends string | number>({ label, options, value, pick }: { label: string; options: { value: T; label: string }[]; value: T; pick: (value: T) => void }) {
  return <div className="seg" role="group" aria-label={label}>{options.map((o) => <button key={o.value} aria-pressed={o.value === value} onClick={() => pick(o.value)}>{o.label}</button>)}</div>
}

type Props = { spend: Spend; change: (part: Partial<Spend>) => void }

/** The spend policies, set right where the job is described. */
export function Guardrails({ spend, change }: Props) {
  const { budget, askAbove } = spend
  // The amount last typed, kept while another choice is selected.
  const [line, setLine] = useState(() => (askAbove ? String(askAbove / 100) : '30'))
  const mode = askAbove === null ? 'never' : askAbove === 0 ? 'always' : 'above'
  // There is no asking above more than can be spent.
  const most = budget / 100
  const cents = Math.min(most, Math.max(1, Math.round(Number(line) || 0))) * 100
  const spendUpTo = (b: number) => {
    if (askAbove !== null && askAbove > b) { setLine(String(b / 100)); change({ budget: b, askAbove: b }) }
    else change({ budget: b })
  }
  return (
    <>
      <ul className="rules" aria-label="Your guardrails">
        <li><span><Icon name="wallet" />Spend up to</span><Seg label="Budget, fee included" value={budget} pick={spendUpTo} options={BUDGETS.map((b) => ({ value: b, label: money(b) }))} /></li>
        <li><span><Icon name="hand" />Ask me first</span><Seg label="Ask me before buying" value={mode} pick={(m) => change({ askAbove: m === 'never' ? null : m === 'always' ? 0 : cents })} options={[{ value: 'always', label: 'Always' }, { value: 'above', label: 'Above $' }, { value: 'never', label: 'Never' }]} /></li>
        {mode === 'above' && (
          <li>
            <span><Icon name="card" /><label htmlFor="above">Ask me above</label></span>
            <span className="amount">$<input id="above" type="number" inputMode="numeric" min={1} max={most} value={line} onChange={(e) => { setLine(e.target.value); const n = Math.round(Number(e.target.value)); if (n >= 1) change({ askAbove: Math.min(n, most) * 100 }) }} onBlur={() => setLine(String((askAbove ?? cents) / 100))} /></span>
          </li>
        )}
        <li><span><Icon name="shield" />Can only pay</span><span className="v">2 approved sellers</span></li>
      </ul>
    </>
  )
}

/** The same rules while the job runs: locked, and ticked as Eve's payments pass them. */
export function Checked({ spend, ticks, paying }: { spend: Spend; ticks: [boolean, boolean, boolean | 'refused']; paying: boolean }) {
  const { budget, askAbove } = spend
  const rows: [IconName, string, string][] = [
    ['wallet', 'Spend up to', money(budget)],
    ['hand', 'Ask me first', askAbove === null ? 'Never' : askAbove === 0 ? 'Always' : `Above ${money(askAbove)}`],
    ['shield', 'Can only pay', '2 approved sellers'],
  ]
  return (
    <ul className={`rules checked ${paying ? 'paying' : ''}`} aria-label="Your guardrails">
      {rows.map(([icon, name, value], i) => (
        <li key={name}><span><Icon name={icon} />{name}</span><span className="v">{value}<i className={`tick ${ticks[i] === 'refused' ? 'no' : ticks[i] ? 'on' : ''}`} aria-hidden="true"><Icon name={ticks[i] === 'refused' ? 'x' : 'check'} /></i></span></li>
      ))}
    </ul>
  )
}
