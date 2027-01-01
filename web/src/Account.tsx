import { Suspense, lazy, useEffect, useRef, useState } from 'react'
import type { Balance, Job, Kept, Session } from '../../shared/api.ts'
import { CATALOG } from '../../shared/catalog.ts'
import { AGENT } from '../../shared/shop.ts'
import { post } from './engines.ts'
import { Appearance } from './Appearance.tsx'
import { Art } from './art.tsx'
import { Icon } from './icons.tsx'

const Keep = lazy(() => import('./Keep.tsx'))
const dollars = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
const explorer = 'https://explore.testnet.tempo.xyz'
/** "Today 14:05", or the date for anything older. */
const when = (at: number) => {
  const then = new Date(at)
  const time = then.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return then.toDateString() === new Date().toDateString() ? `Today ${time}` : then.toLocaleDateString([], { day: 'numeric', month: 'short' })
}

/** What the visitor's wallet holds, read again whenever money may have moved. Null until there is a wallet and an answer. */
export function useBalance(address: string | undefined, moves: number) {
  const [balance, setBalance] = useState<{ address: string; cents: number } | null>(null)
  useEffect(() => {
    if (!address) return
    let stale = false
    // If the network does not answer, the last known balance stays.
    post<Balance>('wallet').then((b) => { if (!stale) setBalance(b) }).catch(() => {})
    return () => { stale = true }
  }, [address, moves])
  return balance && balance.address === address ? dollars(balance.cents) : null
}

/** The picture for a present, as the shop drew it. A job that bought nothing shows the shop. */
const kindOf = (present: string | null) => CATALOG.find((p) => p.name === present)?.category ?? 'store'

type Props = {
  session: Session | null
  balance: string | null
  /** What the agent may still spend, or null when it may not spend at all. */
  agentMaySpend: number | null
  /** Takes the agent's permission away. Missing while the agent is in the middle of a job. */
  onRevoke?: () => void
  /** Changes whenever money may have moved, so the balance is read again. */
  moves: number
  busy: boolean; keepAppId: string | null; kept: Kept | null; onKept: (kept: Kept) => void; onLeft: () => void
}

/** The wallet at the top right, and the wallet it opens. */
export function Account({ session, balance, agentMaySpend, onRevoke, moves, busy, keepAppId, kept, onKept, onLeft }: Props) {
  const [open, setOpen] = useState(false)
  const [recent, setRecent] = useState<{ address: string; list: Job[] } | null>(null)
  const [copied, setCopied] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const address = kept?.address ?? session?.address

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])

  useEffect(() => {
    if (!open || !address) return
    let stale = false
    post<Job[]>('activity').then((list) => { if (!stale) setRecent({ address, list }) }).catch(() => {})
    return () => { stale = true }
  }, [open, address, moves])
  useEffect(() => setCopied(false), [open, address])
  const history = recent && recent.address === address ? recent.list : null

  return (
    <div className="account" ref={root}>
      <button ref={button} className="purse" aria-label={`${kept ? 'Your wallet, kept' : 'Your wallet'}${balance ? `, ${balance} of test money` : ''}`} aria-expanded={open} aria-controls="wallet" onClick={() => setOpen(!open)}>
        <Art k="wallet" />
        <b>{balance ?? 'Wallet'}</b><span>test money</span>
        {kept && <i aria-hidden="true" />}
      </button>
      {/* Hidden rather than removed, so a half-finished sign-in survives closing the menu. */}
      <section id="wallet" className="card panel" aria-label="Your wallet" hidden={!open}>
        <div className="panel-head">
          <h2>Your wallet</h2>
          {address && (
            <button className="address" aria-label="Copy your address" onClick={() => void navigator.clipboard.writeText(address).then(() => setCopied(true), () => {})}>
              <span>{copied ? 'Copied' : `${address.slice(0, 6)}…${address.slice(-4)}`}</span><Icon name={copied ? 'check' : 'copy'} />
            </button>
          )}
        </div>
        {address ? (
          <>
            <div className="funds">
              <Art k="wallet" />
              <div><div className="balance">{balance ?? '…'}</div><div className="unit">Test money</div></div>
            </div>
            <ul className="rules">
              <li>
                <span><Icon name="shield" /><span>{AGENT} can spend{agentMaySpend === null && kept && <small>She's still linked to this wallet</small>}</span></span>
                <span className="v">{agentMaySpend === null ? 'Nothing' : `Up to ${dollars(agentMaySpend)}`}{agentMaySpend !== null && onRevoke && <button className="sec" onClick={onRevoke}>Revoke</button>}</span>
              </li>
            </ul>
            <div className="bought">
              <div className="panel-head">
                <h3>Recent purchases</h3>
                <a href={`${explorer}/address/${address}`} target="_blank" rel="noreferrer">All payments<Icon name="external" /></a>
              </div>
              {!history || history.length === 0 ? <p className="none">{history ? `Nothing yet. What ${AGENT} buys shows up here.` : 'Loading…'}</p> : (
                <ul>
                  {history.slice(0, 3).map((job) => (
                    <li key={job.id}>
                      <a href={job.txUrl} target="_blank" rel="noreferrer">
                        <span className={`thumb ${job.present ? '' : 'empty'}`}><Art k={kindOf(job.present)} /></span>
                        <span className="what"><b>{job.present ?? 'Nothing bought'}</b><small>{when(job.at)}</small></span>
                        <span className="amount">{dollars(job.cents)}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        ) : (
          <div className="funds empty">
            <Art k="wallet" />
            <p><b>No wallet yet</b>Hire {AGENT} to get one, loaded with test money.</p>
          </div>
        )}
        {keepAppId && (
          <Suspense fallback={null}>
            <Keep appId={keepAppId} hasWallet={session !== null} busy={busy} kept={kept} onKept={onKept} onLeft={onLeft} onProblem={() => setOpen(true)} />
          </Suspense>
        )}
        <Appearance />
      </section>
    </div>
  )
}
