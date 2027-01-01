import { useEffect, useState } from 'react'
import type { Config, Kept } from '../../shared/api.ts'
import { AGENT, FEE, TEMPLATES, cleanJob, money } from '../../shared/shop.ts'
import { Account, useBalance } from './Account.tsx'
import { Copilot } from './Copilot.tsx'
import { Checked, Guardrails, loadDefaults, save, type Spend } from './Guardrails.tsx'
import { Intent } from './Intent.tsx'
import { Icon } from './icons.tsx'
import { Receipt } from './Receipt.tsx'
import { isBusy, isOver, paymentsOf, useAgent, useAgentWallet, type Settings } from './useAgent.ts'

export function App() {
  const [settings, setSettings] = useState<Settings>(() => ({ ...loadDefaults(), job: TEMPLATES[0].job }))
  const [kept, setKept] = useState<Kept | null>(null)
  const [config, setConfig] = useState<Config | null>(null)
  const { wallet, refresh } = useAgentWallet()
  const agent = useAgent(settings, kept?.address, refresh)
  const { run, session, tip } = agent
  const form = run.stage === 'form'
  const busy = isBusy(run.stage) || run.stopping || tip.sending || run.test?.stage === 'asking'
  const over = isOver(run.stage)
  const change = (part: Partial<Settings>) => {
    const next = { ...settings, ...part }
    setSettings(next)
    if (!('job' in part)) save({ budget: next.budget, askAbove: next.askAbove })
  }
  const moves = (run.left ?? 0) + paymentsOf(run).length
  const balance = useBalance(kept?.address ?? session?.address, moves)
  const ready = cleanJob(settings.job) !== null

  useEffect(() => {
    fetch('/config').then((r) => r.json()).then(setConfig).catch(() => {})
  }, [])
  const onKept = (next: Kept) => {
    // Coming back to an earlier wallet replaces the one from this visit.
    if (session && session.address !== next.address) agent.forget()
    setKept(next)
  }

  /** Back to the start, with the place to change something in view. */
  const back = (focus: string) => {
    agent.again()
    setTimeout(() => {
      const target = document.querySelector<HTMLElement>(focus)
      target?.scrollIntoView({ block: 'nearest' })
      target?.focus({ preventScroll: true })
    })
  }
  const hire = () => {
    agent.hire()
    // The button is about to go, so the keyboard moves on to Eve, brought fully into view.
    setTimeout(() => {
      const eve = document.querySelector<HTMLElement>('.copilot')
      eve?.focus({ preventScroll: true })
      eve?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    }, 60)
  }

  // Each rule is ticked once a payment has passed it.
  const refused = run.test?.stage === 'refused'
  const paid = run.reviews !== null || run.stage === 'payCheck'
  const ticks: [boolean, boolean, boolean | 'refused'] = [paid, run.order !== null || run.stage === 'payShop', refused ? 'refused' : paid]
  const spend: Spend = { budget: settings.budget, askAbove: settings.askAbove }
  const mayStillSpend = form || run.ended || !session ? null : (run.left ?? 0) + (run.fee ? 0 : FEE)

  return (
    <main>
      <header className="top">
        <span className="demo">Demo with test money</span>
        <Account session={session} balance={balance} agentMaySpend={mayStillSpend} moves={moves} onRevoke={over && !run.ended && !run.stopping ? () => void agent.letGo() : undefined} busy={busy} keepAppId={config?.keepAppId ?? null} kept={kept} onKept={onKept} onLeft={() => { setKept(null); agent.forget() }} />
      </header>
      <div>
        <h1>Meet Eve, <span>your AI shopping agent</span></h1>
        <p className="lede">Say who the present is for and set a budget. {AGENT} can't break your rules.</p>
      </div>

      <div className="cols">
        <section className="card brief" aria-label="Your job">
          {form ? (
            <>
              <Intent job={settings.job} change={(job) => change({ job })} />
              <Guardrails spend={spend} change={change} />
              <button className="pri hire" disabled={!ready} onClick={hire}>Hire {AGENT}<Icon name="arrow" /></button>
              <p className="why">{ready ? `${money(FEE)} fee, paid last and only if she buys something.` : 'First say what you want, in a few words.'}</p>
            </>
          ) : (
            <>
              <h2>Your job for {AGENT}</h2>
              <blockquote>{settings.job}</blockquote>
              <Checked spend={spend} ticks={ticks} paying={run.stage === 'payCheck' || run.stage === 'payShop' || run.stage === 'payFee'} />
              {run.stage !== 'busy' && <Receipt run={run} budget={settings.budget} />}
            </>
          )}
        </section>
        <Copilot agent={agent} settings={settings} wallet={wallet} balance={balance} guard={config?.guard} onEdit={() => back('.brief .seg button[aria-pressed=true]')} onRewrite={() => back('#job')} />
      </div>

      <footer>
        <p>This is a demo. The money is test money with no real value, and the shop, its products and ratings are made up.</p>
        <p>Built by <a href="https://rahulrumalla.com" target="_blank" rel="noreferrer">Rahul Rumalla</a></p>
      </footer>
    </main>
  )
}
