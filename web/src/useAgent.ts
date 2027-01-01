import { useCallback, useEffect, useRef, useState } from 'react'
import type { AgentWallet, ChoiceResult, JobStatus, OrderResult, Paid, PaidStep, ReviewResult, Session, UnderstandResult } from '../../shared/api.ts'
import { AGENT, FEE, SHOP, REVIEWS, money, needsApproval, type Policies, type Reviewed, type Search } from '../../shared/shop.ts'
import { SCAN_MS } from './Scan.tsx'
import { CHAR_MS } from './Thought.tsx'
import { findOut } from './payments.ts'
import { createEngine, EngineError, messageOf, type Engine, type Settled } from './engines.ts'

export type Working = 'setup' | 'understand' | 'search' | 'quote' | 'payCheck' | 'compare' | 'choose' | 'chosen' | 'shopPrice' | 'approve' | 'payShop' | 'payFee' | 'checking'
/**
 * How a job can finish. `unread`: nothing to go on in the request. `nofit`: nothing in the price range.
 * `feeDue`: bought, but the fee is not paid. `unsure`: a payment got no answer. `busy`: a job is under way elsewhere.
 */
export type Ending = 'done' | 'unread' | 'nofit' | 'declined' | 'stopped' | 'failed' | 'feeDue' | 'unsure' | 'busy' | 'replaced'
export type Stage = 'form' | Working | Ending
export type { Paid }
export type Settings = Policies & { job: string }
/** The visitor asking the agent to pay a seller outside the rules. */
export type RuleTest = { stage: 'asking' } | { stage: 'refused'; refusedBy: 'privy' | 'app'; technical: string } | { stage: 'failed'; error: string }
type Run = {
  stage: Stage
  /** The step that was under way when a run failed or was stopped. */
  reached: Working
  /** The payment being looked up, after its answer went missing. */
  checking: PaidStep | null
  /** The visitor's no is on its way to the server. */
  declining: boolean
  error: string
  read: UnderstandResult | null
  found: Search | null
  products: Reviewed[]
  pick: Reviewed | null
  choice: ChoiceResult | null
  reviews: Paid | null
  order: Paid | null
  fee: Paid | null
  tips: Paid[]
  /** What the agent may still spend on the job. The fee is held apart. */
  left: number | null
  /** What was sent back and forth, step by step. */
  technical: { title: string; text: string }[]
  test: RuleTest | null
  stopping: boolean
  /** The agent has been let go and cannot spend. */
  ended: boolean
  endError: string
}
export type Tip = { sending: boolean; bad?: boolean; note: string }

const FRESH: Run = { stage: 'form', reached: 'setup', checking: null, declining: false, error: '', read: null, found: null, products: [], pick: null, choice: null, reviews: null, order: null, fee: null, tips: [], left: null, technical: [], test: null, stopping: false, ended: false, endError: '' }
const NO_TIP: Tip = { sending: false, note: '' }
const ENDINGS: Stage[] = ['done', 'unread', 'nofit', 'declined', 'stopped', 'failed', 'feeDue', 'unsure', 'busy', 'replaced']
export const isOver = (stage: Stage): stage is Ending => ENDINGS.includes(stage)
export const isBusy = (stage: Stage) => stage !== 'form' && !isOver(stage)
export const paymentsOf = (run: Pick<Run, 'reviews' | 'order' | 'fee' | 'tips'>) => [run.reviews, run.order, run.fee, ...run.tips].filter((p) => p !== null)

/** The agent's own wallet, which every visitor pays into. Null until the network has answered. */
export function useAgentWallet() {
  const [wallet, setWallet] = useState<AgentWallet | null>(null)
  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/agent', { signal: AbortSignal.timeout(10_000) })
      if (response.ok) setWallet(await response.json() as AgentWallet)
    } catch { /* The last known balance stays. */ }
  }, [])
  useEffect(() => {
    void refresh()
    const timer = setInterval(() => { if (!document.hidden) void refresh() }, 10_000)
    return () => clearInterval(timer)
  }, [refresh])
  return { wallet, refresh }
}

type Go = (stage: Working | Exclude<Ending, 'failed'>, extra?: Partial<Run>) => void
/** What a running job needs to move on, and to be stopped. */
type Flow = { go: Go; pause: (ms: number) => Promise<void>; readable: <T>(promise: Promise<T>, ms?: number) => Promise<T>; note: (title: string, text: string) => void }
type Results = { reviews: Settled<ReviewResult>; order: Settled<OrderResult>; fee: Settled<OrderResult> }

export function useAgent({ budget, askAbove, job }: Settings, kept: string | undefined, agentWasPaid: () => Promise<void>) {
  const [run, setRun] = useState<Run>(FRESH)
  const [session, setSession] = useState<Session | null>(null)
  const [tip, setTip] = useState<Tip>(NO_TIP)
  const engine = useRef<Engine | null>(null)
  // Results of a job that is over are dropped.
  const current = useRef(0)
  // The next job waits for this, so a late ending cannot stop it.
  const closing = useRef<Promise<unknown>>(Promise.resolve())
  const stop = useRef({ asked: false, now: () => {} })

  /** Back to the start. The test wallet stays for the next job. */
  const again = useCallback(() => {
    current.current++
    // The server may still hold the last job open.
    if (engine.current) closing.current = engine.current.end().catch(() => {})
    engine.current = null
    setRun(FRESH)
    setTip(NO_TIP)
  }, [])
  const forget = useCallback(() => {
    // The wallet is no longer this visitor's here, so there is nothing to end.
    engine.current = null
    again()
    setSession(null)
  }, [again])

  const steps = async (id: number, from: Working, work: (flow: Flow) => Promise<void>) => {
    let at = from
    const check = () => {
      if (id !== current.current) throw new Cancelled()
      if (stop.current.asked) throw new Stopped()
    }
    // Pressing Stop cuts a pause short.
    const pause = (ms: number) => new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms)
      stop.current.now = () => { clearTimeout(timer); resolve() }
      if (stop.current.asked) stop.current.now()
    })
    /** Waits for the real result, and at least long enough for the step to be read. */
    const readable = async <T,>(promise: Promise<T>, ms = 2400) => (await Promise.all([promise, pause(ms)]))[0]
    const go: Go = (stage, extra = {}) => {
      if (id !== current.current) throw new Cancelled()
      // Whatever has already happened is recorded, even when stopping.
      setRun((r) => ({ ...r, ...extra }))
      check()
      // Looking a payment up is not a step of its own.
      if (!isOver(stage) && stage !== 'checking') at = stage
      setRun((r) => ({ ...r, stage, reached: at }))
    }
    const note = (title: string, text: string) => { if (id === current.current && text) setRun((r) => ({ ...r, technical: [...r.technical, { title, text }] })) }
    try {
      await work({ go, pause, readable, note })
    } catch (error) {
      if (error instanceof Cancelled || id !== current.current) return
      // Stopping makes the next payment fail, which is expected.
      setRun((r) => {
        // Said first, because it is true whether or not Stop was pressed.
        if (error instanceof EngineError && error.replaced) return { ...r, stage: 'replaced', reached: at, error: error.message }
        // Letting the agent go may already have found a payment that is still open.
        if (stop.current.asked) return r.stage === 'unsure' ? r : { ...r, stage: 'stopped', reached: at }
        if (error instanceof Unsure) return { ...r, stage: 'unsure', reached: at, checking: error.step }
        if (error instanceof EngineError && error.busy) return { ...r, stage: 'busy', reached: at }
        return { ...r, stage: 'failed', reached: at, error: messageOf(error) }
      })
    }
  }

  /**
   * When the answer to a payment goes missing, asks the server what happened before saying anything.
   * The result if it was paid, null if it was not, and undefined if there is no telling yet.
   */
  const lookUp = async <K extends PaidStep>(flow: Flow, step: K): Promise<Results[K] | null | undefined> => {
    flow.go('checking', { checking: step })
    const found = await findOut(() => engine.current!.status(), step, (tries) => flow.pause(tries ? 2500 : 1200))
    // Settled, so nothing on screen should still call it open.
    if (found !== undefined) flow.go('checking', { checking: null })
    return found as Results[K] | null | undefined
  }
  const paying = async <K extends PaidStep>(flow: Flow, step: K, call: () => Promise<Results[K]>, ms: number): Promise<Results[K]> => {
    try {
      return await flow.readable(call(), ms)
    } catch (error) {
      // A newer job refuses the step before anything is paid.
      if (stop.current.asked || (error instanceof EngineError && error.replaced)) throw error
      const found = await lookUp(flow, step)
      if (found) return found
      if (found === null) throw error
      throw new Unsure(step)
    }
  }

  const payTheFee = async (flow: Flow) => {
    let fee: Results['fee']
    try {
      fee = await paying(flow, 'fee', () => engine.current!.payFee(), 4500)
    } catch (error) {
      // The present is bought, so this is only about the fee.
      if (stop.current.asked || (error instanceof EngineError && error.replaced)) throw error
      return flow.go('feeDue', { error: error instanceof Unsure ? 'I could not check whether it went through. Trying again will not pay twice.' : messageOf(error) })
    }
    flow.note(FEE_LINE, fee.technical)
    await agentWasPaid()
    flow.go('done', { fee: { who: FEE_LINE, ...fee.payment }, left: fee.left })
  }
  const ordered = (flow: Flow, paid: Results['order'], name: string) => {
    flow.note('The order', paid.technical)
    flow.go('payFee', { order: { who: `${SHOP}, ${name}`, ...paid.payment }, left: paid.left })
    return payTheFee(flow)
  }
  const buy = async (flow: Flow, approved: boolean, pick: Reviewed) => {
    flow.go('payShop')
    await ordered(flow, await paying(flow, 'order', () => engine.current!.payOrder(approved, pick), 3400), pick.name)
  }
  const reviewed = async (flow: Flow, result: Results['reviews']) => {
    const { go, pause, readable, note } = flow
    const agent = engine.current!
    go('compare', { products: result.products, reviews: { who: REVIEWS, ...result.payment }, left: result.left })
    // Long enough for the scores to come in one by one.
    await pause(4800)
    go('choose')
    const choice = await readable(agent.choose())
    note('The pick', choice.technical)
    if (!choice.pick) return go('nofit')
    go('chosen', { pick: choice.pick, choice })
    // Time to read why.
    await pause(choice.by === 'claude' ? choice.reason.length * CHAR_MS + 2500 : 2200)
    go('shopPrice')
    const order = await readable(agent.quoteOrder(), 1600)
    note("The shop's price", order.technical)
    if (needsApproval({ askAbove }, choice.pick.price)) return go('approve')
    await buy(flow, false, choice.pick)
  }

  /** `replace` stops a job that is under way elsewhere. */
  const hire = (replace = false) => {
    if (run.stage !== 'form' && run.stage !== 'busy') return
    const id = ++current.current
    const agent = (engine.current = createEngine())
    stop.current = { asked: false, now: () => {} }
    setRun({ ...FRESH, stage: 'setup', left: budget - FEE })
    void steps(id, 'setup', async (flow) => {
      const { go, pause, readable, note } = flow
      await closing.current
      const started = await agent.start({ budget, askAbove }, job, kept, replace)
      if (started) setSession(started)
      go('understand')
      const read = await readable(agent.understand(), 1400)
      note('Reading your request', read.technical)
      go('understand', { read })
      if (!read.likes.length) return go('unread')
      await pause(2000)
      go('search')
      const { technical: searched, ...found } = await readable(agent.search(), 1200)
      note('The search', searched)
      go('search', { found })
      await pause(SCAN_MS)
      if (!found.shortlist.length) return go('nofit')
      go('quote')
      const asked = await readable(agent.quoteReviews())
      go('payCheck')
      const result = await paying(flow, 'reviews', () => agent.payReviews(), 3400)
      note('The reviews', `${asked.technical}\n\n${result.technical}`)
      await reviewed(flow, result)
    })
  }

  /** Asks again about a payment that got no answer, and carries on from there. */
  const recheck = () => {
    const step = run.checking
    if (run.stage !== 'unsure' || !step) return
    // A Stop pressed earlier has done its work, and must not cut the checking short.
    stop.current = { asked: false, now: () => {} }
    // Taken over: an older run still waiting for its answer must not carry on beside this one.
    void steps(++current.current, run.reached, async (flow) => {
      const found = await lookUp(flow, step)
      if (found === undefined) throw new Unsure(step)
      // The agent was let go, so the job ends here with whatever did happen.
      if (run.ended) return flow.go('stopped', found ? { [step]: { who: step === 'reviews' ? REVIEWS : step === 'fee' ? FEE_LINE : `${SHOP}, ${run.pick!.name}`, ...found.payment } } : {})
      if (found === null) throw new EngineError('That payment did not go through, so nothing was paid.')
      if (step === 'reviews') return reviewed(flow, found as Results['reviews'])
      if (step === 'fee') { await agentWasPaid(); return flow.go('done', { fee: { who: FEE_LINE, ...found.payment }, left: found.left }) }
      await ordered(flow, found as Results['order'], run.pick!.name)
    })
  }
  const retryFee = () => {
    if (run.stage === 'feeDue') void steps(current.current, 'payFee', async (flow) => { flow.go('payFee', { error: '' }); await payTheFee(flow) })
  }
  const approve = () => {
    if (run.stage === 'approve' && !run.declining) void steps(current.current, 'payShop', (flow) => buy(flow, true, run.pick!))
  }
  /** The server has to hear the no, so that nothing can pay for this present afterwards. */
  const decline = async () => {
    if (run.stage !== 'approve' || run.declining) return
    const id = current.current
    setRun((r) => ({ ...r, declining: true, endError: '' }))
    try {
      await engine.current!.decline()
      if (id === current.current) setRun((r) => ({ ...r, declining: false, stage: 'declined' }))
    } catch (error) {
      if (id !== current.current) return
      if (error instanceof EngineError && error.replaced) setRun((r) => ({ ...r, declining: false, stage: 'replaced', error: error.message }))
      else setRun((r) => ({ ...r, declining: false, endError: `${messageOf(error)} Your no has not been recorded yet.` }))
    }
  }

  /** What the server says was paid, added to the receipt where an answer never reached the page. */
  const caughtUp = (r: Run, paid: Partial<JobStatus>): Run => ({
    ...r,
    reviews: r.reviews ?? (paid.reviews ? { who: REVIEWS, ...paid.reviews.payment } : null),
    order: r.order ?? (paid.order ? { who: paid.product ? `${SHOP}, ${paid.product}` : SHOP, ...paid.order.payment } : null),
    fee: r.fee ?? (paid.fee ? { who: FEE_LINE, ...paid.fee.payment } : null),
  })

  /** Takes the agent's permission away, also in the middle of a job. */
  const letGo = async () => {
    const id = current.current
    const working = isBusy(run.stage)
    stop.current.asked = true
    setRun((r) => ({ ...r, stopping: true, endError: '' }))
    try {
      // Waits for a payment that was already on its way. Stop is about this job only; letting the agent go ends them all.
      const paid = await engine.current!.end(!working)
      if (id !== current.current) return
      stop.current.now()
      if ('replaced' in paid && paid.replaced) {
        // Nothing of this page's is left to stop, and the newer job is left alone.
        current.current++
        setRun((r) => ({ ...r, stopping: false, stage: 'replaced', error: 'This job was replaced by another one, for example in a second tab. Stopping here leaves that one running.' }))
        return
      }
      setRun((r) => {
        const next = caughtUp(r, paid as Partial<JobStatus>)
        const unsure = 'unsure' in paid ? paid.unsure[0] : undefined
        // Nothing is running while it waits for approval, so the job is stopped from here.
        const stage = unsure ? 'unsure' : working && (r.stage === 'approve' || r.stage === 'checking') ? 'stopped' : r.stage
        return { ...next, stopping: false, ended: true, stage, checking: unsure ?? r.checking }
      })
    } catch (error) {
      stop.current.asked = false
      if (id === current.current) setRun((r) => ({ ...r, stopping: false, endError: messageOf(error) }))
    }
  }

  const breakRule = async () => {
    const id = current.current
    setRun((r) => ({ ...r, test: { stage: 'asking' } }))
    const asked = engine.current!.breakRule().then((t) => ({ stage: 'refused' as const, ...t }), (e) => ({ stage: 'failed' as const, error: messageOf(e) }))
    const [test] = await Promise.all([asked as Promise<RuleTest>, new Promise((resolve) => setTimeout(resolve, 1600))])
    if (id !== current.current) return
    setRun((r) => ({ ...r, test, technical: test.stage === 'refused' ? [...r.technical, { title: 'The refused payment', text: test.technical }] : r.technical }))
  }

  const sendTip = async (cents: number) => {
    const id = current.current
    const agent = engine.current!
    const before = run.tips.length
    setTip({ sending: true, note: `Sending ${money(cents)}…` })
    try {
      const paid = await agent.tip(cents).catch(async (error) => {
        const status = await agent.status().catch(() => null)
        const found = status?.tips[before]
        if (!found) throw status ? error : new EngineError('I could not check whether the tip went through. Your wallet shows what was paid.')
        return { payment: found, left: (run.left ?? 0) - found.cents }
      })
      await agentWasPaid()
      if (id !== current.current) return
      setRun((r) => ({ ...r, left: paid.left, tips: [...r.tips, { who: `Tip for ${AGENT}`, ...paid.payment }] }))
      setTip({ sending: false, note: `${money(cents)} added to ${AGENT}'s wallet. Thank you.` })
    } catch (error) {
      if (id === current.current) setTip({ sending: false, bad: true, note: messageOf(error) })
    }
  }

  return { run, session, tip, hire, again, forget, approve, decline, letGo, breakRule, sendTip, recheck, retryFee }
}

class Cancelled extends Error {}
class Stopped extends Error {}
/** How the fee is named on the receipt. */
const FEE_LINE = `${AGENT}'s fee`
class Unsure extends Error {
  step: PaidStep
  constructor(step: PaidStep) { super(step); this.step = step }
}
