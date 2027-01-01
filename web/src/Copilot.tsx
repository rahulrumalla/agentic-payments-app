import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { AgentWallet, Guard } from '../../shared/api.ts'
import { CATALOG } from '../../shared/catalog.ts'
import { AGENT, FEE, REVIEWS, REVIEW_PRICE, SHOP, STRANGER_PRICE, TIPS, likesText, money, priceRange } from '../../shared/shop.ts'
import { ART_KINDS, Art, Stars } from './art.tsx'
import { Icon, Mark } from './icons.tsx'
import { Scan, Six } from './Scan.tsx'
import { Stage as Map, type Flight } from './Stage.tsx'
import { Thought } from './Thought.tsx'
import { isBusy, isOver, paymentsOf, type Settings, type Stage, type useAgent } from './useAgent.ts'

type Agent = ReturnType<typeof useAgent>
type Props = { agent: Agent; settings: Settings; wallet: AgentWallet | null; balance: string | null; guard: Guard | undefined; onEdit: () => void; onRewrite: () => void }

const TRAIL = ['Read', 'Search', 'Reviews', 'Choose', 'Buy']
/** Stages that say nothing about how far the job got. */
type Halted = 'stopped' | 'failed' | 'checking' | 'unsure' | 'replaced'
/** Where each step sits on the trail. */
const AT: Record<Exclude<Stage, Halted>, number> = { form: -1, setup: 0, understand: 0, unread: 0, search: 1, nofit: 1, quote: 2, payCheck: 2, compare: 2, choose: 3, chosen: 3, shopPrice: 4, approve: 4, declined: 4, payShop: 4, payFee: 4, done: 5, feeDue: 4, busy: -1 }
const REFUSED_BY = { privy: 'Your wallet', app: 'This app' }
const cash = (cents: number) => `$${(cents / 100).toFixed(2)}`
/** The shop, as a shelf of the kinds of thing it sells. */
const IDLE = [...ART_KINDS.filter((k) => k !== 'wallet' && k !== 'reviews' && k !== 'store'), 'coffee', 'music']

/** Eve's side of the page: where the money is going, what she is doing, and what she needs from you. */
export function Copilot({ agent, settings, wallet, balance, guard, onEdit, onRewrite }: Props) {
  const { run, tip } = agent
  const { stage, read, found, products, pick, choice, order, test } = run
  const [technical, setTechnical] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const work = useRef<HTMLDivElement>(null)
  const decision = useRef<HTMLDivElement>(null)
  const busy = isBusy(stage)
  const over = isOver(stage)
  const halted = stage === 'stopped' || stage === 'failed' || stage === 'checking' || stage === 'unsure' || stage === 'replaced'
  // A stopped job is drawn up to where it got.
  const where: Exclude<Stage, Halted> = halted ? (run.reached === 'checking' ? 'payShop' : run.reached) : stage
  // A job stopped after the purchase still shows it as bought.
  const at = stage === 'stopped' && order ? TRAIL.length : AT[where]
  const bad = (halted && stage !== 'checking' && stage !== 'unsure') || stage === 'unread' || stage === 'nofit' || stage === 'declined' || stage === 'feeDue'
  const waiting = run.stopping || tip.sending || test?.stage === 'asking'
  const likes = read ? likesText(read.likes) : ''
  const yours = settings.budget - paymentsOf(run).reduce((sum, p) => sum + p.cents, 0)
  const { low, high } = priceRange(settings.budget)

  // The payment that is on its way, which the picture shows before there is an answer.
  const paying = stage === 'checking' ? ({ reviews: 'payCheck', order: 'payShop', fee: 'payFee' } as const)[run.checking ?? 'order'] : stage
  const flight: Flight | null = paying === 'payCheck' ? { to: 'rev', cents: REVIEW_PRICE } : paying === 'payShop' && pick ? { to: 'shop', cents: pick.price } : paying === 'payFee' ? { to: 'eve', cents: FEE } : null
  const lastTip = run.tips.at(-1)
  const last: Flight | null = lastTip ? { to: 'eve', cents: lastTip.cents } : run.fee ? { to: 'eve', cents: run.fee.cents } : run.order ? { to: 'shop', cents: run.order.cents } : run.reviews ? { to: 'rev', cents: run.reviews.cents } : null

  useEffect(() => {
    // The keyboard goes to the question when it appears, and back to the panel once it is answered.
    if (stage === 'approve') decision.current?.focus({ preventScroll: true })
    else if (stage === 'payShop' || stage === 'declined') panel.current?.focus({ preventScroll: true })
  }, [stage])
  // What needs reading or answering is brought into view.
  useEffect(() => {
    if (!(stage === 'approve' || over || test || tip.note)) return
    const timer = setTimeout(() => work.current?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 140)
    return () => clearTimeout(timer)
  }, [stage, test?.stage, tip.note])

  const mood = stage === 'done' ? 'happy' : bad ? 'stopped' : stage === 'approve' ? 'asking' : over || stage === 'form' ? '' : 'thinking'
  const letGo = !run.ended && <button className="ghost" disabled={waiting} onClick={() => void agent.letGo()}><Icon name="leave" />{run.stopping ? `Letting ${AGENT} go…` : `Let ${AGENT} go`}</button>
  const why = pick && choice && <>{choice.by === 'claude' ? <Thought who={`${AGENT} says`} text={choice.reason} said={stage !== 'chosen'} /> : <p className="m">{choice.reason}</p>}</>
  const say = test ? (test.stage === 'asking' ? `Bargain Barn wants ${money(STRANGER_PRICE)}. It is not on your list.` : test.stage === 'refused' ? 'Refused. Your wallet never paid.' : 'The test did not work.') : {
    form: `I'm ${AGENT}. Hire me and watch every cent: I ask, your guardrails check, then your wallet pays.`,
    setup: 'Getting you a wallet, filled with free test money.',
    understand: read?.likes.length ? `So they love ${likes}.` : 'Reading what you wrote.',
    search: 'Looking through the shop. Searching is free.',
    quote: `Are they any good? ${REVIEWS} sells ratings for ${money(REVIEW_PRICE)}.`,
    payCheck: `I'm asking your wallet for ${money(REVIEW_PRICE)}.`,
    compare: 'Paid. Here are the ratings.',
    choose: 'Weighing them up.',
    chosen: `My pick: the ${pick?.name}.`,
    shopPrice: `${SHOP} names its price for the ${pick?.name}.`,
    approve: 'Your turn. I only buy if you say yes.',
    payShop: `I'm asking your wallet for ${pick ? money(pick.price) : 'the money'}.`,
    payFee: `Bought. Now my ${money(FEE)}, because the job is done.`,
    done: 'Done. Nothing was spent outside your guardrails.',
    feeDue: 'Bought. My fee did not go through.',
    checking: '',
    unread: '', nofit: '', declined: '', stopped: '', failed: '', unsure: '', busy: '', replaced: '',
  }[stage]

  const shortlist = products.length ? products : found?.shortlist ?? []
  const deal = pick && (stage === 'approve' || stage === 'payShop' || stage === 'payFee' || stage === 'done' || stage === 'feeDue' || (stage === 'checking' && run.checking !== 'reviews'))
  const finished = stage === 'done'

  return (
    <aside className={`card eve copilot ${finished ? 'finished' : ''}`} aria-label={`${AGENT}, your shopping agent`} tabIndex={-1} ref={panel}>
      <Map flight={flight} paid={paymentsOf(run).length} last={last} test={test ? (test.stage === 'refused' ? 'refused' : 'asking') : null} balance={balance} budget={settings.budget} earned={run.fee !== null} mood={mood} />
      <div className="say">
        <p aria-hidden="true">{say}</p>
        {busy && <button className="sec stop" disabled={run.stopping} onClick={() => void agent.letGo()}>{run.stopping ? 'Stopping…' : 'Stop'}</button>}
      </div>
      <div className="sr" role="status">{announce(run.stage, pick?.name)}</div>

      <div className="work" ref={work}>
        {stage === 'form' && (
          <>
            <div className="count"><b>{CATALOG.length.toLocaleString('en-US')}</b><span>items to look through</span></div>
            <div className="shelf idle" aria-hidden="true">{IDLE.map((k, i) => <div className="t" key={i}><Art k={k} alt={i >= 14} /><span className="name">{k[0].toUpperCase() + k.slice(1)}</span></div>)}</div>
          </>
        )}
        {(stage === 'understand' || stage === 'setup') && read && read.likes.length > 0 && (
          <div className="likes">{read.likes.map((like, i) => <div key={like} style={{ '--i': i } as CSSProperties}><Art k={like} />{like}</div>)}</div>
        )}
        {stage === 'search' && read && found && <Scan found={found} likes={read.likes} />}
        {(stage === 'quote' || stage === 'payCheck' || stage === 'compare' || stage === 'choose' || stage === 'chosen' || stage === 'shopPrice' || (stage === 'checking' && run.checking === 'reviews')) && (
          <>
            <Six items={shortlist} pick={pick?.id} revealing={stage === 'compare'} />
            {stage === 'choose' && <Thought who={AGENT} />}
            {why}
          </>
        )}

        {deal && !test && (
          <div className="deal" ref={decision} tabIndex={-1} aria-labelledby="deal-title" role="group">
            <div className="frame">
              {finished && <Burst />}
              <Art k={pick.category} />
              {(finished || order) && <span className="stamp" aria-hidden="true"><Icon name="check" /></span>}
            </div>
            <div className={finished ? 'result' : ''}>
              <h3 id="deal-title">{finished ? `You got the ${pick.name}` : stage === 'approve' ? `Buy the ${pick.name}?` : pick.name}</h3>
              <Stars score={pick.score} big />
              {!finished && <div className="price">{cash(pick.price)}<small>{order ? `paid to ${SHOP}` : 'test money'}</small></div>}
              {why}
              {stage === 'approve' && (
                <>
                  <p className="m">You'd have {cash(yours - pick.price - FEE)} left after my {money(FEE)} fee.{settings.askAbove ? ` You asked me to check above ${money(settings.askAbove)}.` : ''}</p>
                  <div className="row"><button className="pri" disabled={run.stopping || run.declining} onClick={agent.approve}>Approve</button><button className="sec" disabled={run.stopping || run.declining} onClick={() => void agent.decline()}>Decline</button></div>
                </>
              )}
              {stage === 'payShop' && <p className="m">Your wallet pays only after your guardrails pass.</p>}
              {finished && (
                <>
                  <p className="m">{cash(yours)} of your {money(settings.budget)} was never touched.{wallet && wallet.cents > 0 ? ` ${AGENT} has earned ${cash(wallet.cents)} from all visitors.` : ''}</p>
                </>
              )}
            </div>
          </div>
        )}

        {stage === 'checking' && (
          <section className="msg outcome" role="status">
            <h3>Checking whether this was paid<span className="dots" aria-hidden="true"><b>.</b><b>.</b><b>.</b></span></h3>
            <p>The answer did not come back. I will not pay twice.</p>
          </section>
        )}
        {stage === 'unsure' && (
          <section className="msg outcome warn" role="alert">
            <h3>I couldn't check whether this was paid</h3>
            <p>It may have gone through. Check again before you start another job.</p>
            <div className="row"><button className="pri" onClick={agent.recheck}>Check again</button></div>
          </section>
        )}
        {stage === 'feeDue' && (
          <section className="msg outcome warn" role="alert">
            <h3>Bought. Only my fee is outstanding.</h3>
            <p>You got the {pick?.name}. My {money(FEE)} fee did not go through. {run.error}</p>
            {!run.ended && <div className="row"><button className="pri" disabled={waiting} onClick={agent.retryFee}>Retry the fee</button></div>}
          </section>
        )}
        {stage === 'busy' && (
          <section className="msg outcome warn" role="alert">
            <h3>A job is already running</h3>
            <p>This wallet has one under way, in another tab or from before you reloaded. Nothing was started here.</p>
            <div className="row"><button className="pri" onClick={() => agent.hire(true)}>Stop it and hire here</button><button className="sec" onClick={agent.again}>Leave it running</button></div>
          </section>
        )}
        {stage === 'unread' && (
          <section className="msg outcome warn" role="alert">
            <h3>I can't tell what they like</h3>
            <p>Name a thing or two, such as coffee, running or painting. I bought nothing and there is no fee.</p>
            <div className="row"><button className="pri" onClick={onRewrite}>Change the request</button></div>
          </section>
        )}
        {stage === 'nofit' && (
          <section className="msg outcome warn" role="alert">
            <h3>Nothing fits your budget</h3>
            <p>With {money(settings.budget)} I look from {money(low)} to {money(high)}, and found nothing for {likes}. I bought nothing and there is no fee.</p>
            <div className="row"><button className="pri" onClick={onEdit}>Raise the budget</button><button className="sec" onClick={onRewrite}>Change the request</button></div>
          </section>
        )}
        {stage === 'declined' && (
          <section className="msg outcome">
            <h3>Nothing bought</h3>
            <p>You said no, so there is no fee.{run.reviews && ` The reviews cost ${cash(run.reviews.cents)}.`}</p>
          </section>
        )}
        {stage === 'stopped' && (
          <section className="msg outcome">
            <h3>Stopped</h3>
            <p>{order ? `The ${pick?.name} was already bought.${run.fee ? '' : ' I took no fee.'}` : `Nothing was bought and there is no fee.${run.reviews ? ` The reviews cost ${cash(run.reviews.cents)}.` : ''}`}</p>
          </section>
        )}
        {stage === 'replaced' && (
          <section className="msg outcome warn" role="alert">
            <h3>This job was replaced</h3>
            <p>{run.error}</p>
            <div className="row"><button className="pri" onClick={agent.again}>New job</button></div>
          </section>
        )}
        {stage === 'failed' && (
          <section className="msg outcome warn" role="alert">
            <h3>Something went wrong</h3>
            <p>{run.error}</p>
            <div className="row"><button className="pri" onClick={agent.again}>Start over</button></div>
          </section>
        )}

        {test && (
          <div className={`msg outcome test ${test.stage}`}>
            <h3>{test.stage === 'refused' ? 'Your guardrail held' : test.stage === 'failed' ? 'The test did not work' : 'What if Eve is tricked?'}</h3>
            {test.stage === 'refused' ? <p>$0 left your wallet. Blocked by a guardrail: Bargain Barn is not one of your 2 approved sellers, and {AGENT} can't add it, whatever she is told. Refused by: {REFUSED_BY[test.refusedBy].toLowerCase()}.</p>
              : <p>{test.stage === 'failed' ? test.error : `A stranger has asked ${AGENT} for ${money(STRANGER_PRICE)}. She is about to ask your wallet to pay. Watch the guardrails.`}</p>}
          </div>
        )}

        {over && stage !== 'failed' && stage !== 'unread' && stage !== 'nofit' && stage !== 'busy' && stage !== 'unsure' && stage !== 'replaced' && (
          <div className="after">
            {run.ended && <p role="status"><strong>{AGENT} can't spend your money any more.</strong></p>}
            <div className="row">
              {finished && !test && !run.ended ? (
                <>
                  <button className="pri" disabled={waiting} onClick={() => void agent.breakRule()}>Watch {AGENT} try to pay a stranger</button>
                  <button className="ghost" disabled={waiting} onClick={agent.again}>New job</button>
                </>
              ) : (
                <>
                  <button className={stage === 'feeDue' ? 'sec' : 'pri'} disabled={waiting} onClick={agent.again}>New job</button>
                  {stage === 'declined' && !test && !run.ended && <button className="sec" disabled={waiting} onClick={() => void agent.breakRule()}>Watch {AGENT} try to pay a stranger</button>}
                </>
              )}
            </div>
            <div role="status" className={`small tip-note ${tip.bad ? 'bad' : ''}`}>{tip.note && <>{!tip.sending && <Mark ok={!tip.bad} />}{tip.note}</>}</div>
            {!run.ended && test?.stage !== 'asking' && (
              <details className="more">
                <summary>{finished ? `Tip ${AGENT} or let her go` : `Let ${AGENT} go`}</summary>
                {finished && (
                  <div className="tip" role="group" aria-label={`Tip ${AGENT}`}>
                    <span>Tip {AGENT}</span>
                    {TIPS.map((t) => <button key={t} className="chip" disabled={waiting} onClick={() => void agent.sendTip(t)}>{money(t)}</button>)}
                  </div>
                )}
                {letGo}
              </details>
            )}
          </div>
        )}
        {run.endError && <p role="alert" className="error small"><Icon name="x" />{run.endError}</p>}
      </div>

      {!test && at >= 0 && (
        <ol className="trail" aria-label="Progress">
          {TRAIL.map((label, i) => {
            const s = i < at ? 'done' : i === at ? (bad ? 'stopped' : 'now') : ''
            return <li key={label} className={s} aria-current={s === 'now' ? 'step' : undefined}><Mark ok={s !== 'stopped'} />{label}</li>
          })}
        </ol>
      )}

      {run.technical.length > 0 && (
        <div className="technical">
          <button className="ghost" aria-expanded={technical} onClick={() => setTechnical(!technical)}><Icon name="chevron" />{technical ? 'Hide' : 'Show'} technical details</button>
          {technical && <div className="mono">{run.technical.map((t, i) => <div key={i}><b>{t.title}</b>{`\n${t.text}`}</div>)}{guard && <div><b>Wallet rules</b>{`\nsellers checked by ${guard === 'privy' ? 'Privy and this app' : 'this app'}`}</div>}</div>}
        </div>
      )}
    </aside>
  )
}

/** One burst behind the present, once a job. */
const Burst = () => <span className="burst" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <b key={i} style={{ '--r': `${(i * 360) / 14}deg` } as CSSProperties} />)}</span>

/** One short line for screen readers at each change. */
const announce = (stage: Stage, present: string | undefined) => ({
  form: '',
  setup: 'Getting you a wallet.',
  understand: 'Reading your request.',
  search: 'Searching the shop.',
  quote: 'The review service names its price.',
  payCheck: 'Paying for the reviews.',
  compare: 'Comparing the ratings.',
  choose: 'Choosing a present.',
  chosen: `She picked ${present}.`,
  shopPrice: 'The shop names its price.',
  approve: 'Waiting for you to approve.',
  payShop: 'Paying the shop.',
  payFee: `Paying ${AGENT}.`,
  replaced: 'This job was replaced by another one.',
  checking: 'Checking whether this was paid.',
  feeDue: 'Bought. The fee did not go through.',
  unsure: 'Could not check whether this was paid.',
  busy: 'A job is already running.',
  done: `Job done. You got ${present}.`,
  unread: 'Stopped. She could not tell what they like.',
  nofit: 'Stopped. Nothing fits your budget.',
  declined: 'Stopped, because you said no.',
  stopped: 'Stopped.',
  failed: 'Stopped. Something did not work.',
}[stage])
