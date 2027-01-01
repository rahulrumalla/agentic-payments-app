import { randomUUID } from 'node:crypto'
import { Receipt } from 'mppx'
import { Budget, Mppx, tempo } from 'mppx/client'
import { isAddressEqual, type Address, type LocalAccount } from 'viem'
import { getBlockNumber } from 'viem/actions'
import { Actions } from 'viem/tempo'
import { findPayment } from './activity.ts'
import { CHAIN_ID, EXPLORER, PATH_USD, centsToUnits, unitsToCents, type TempoClient } from './chain.ts'
import { choose, understand, type Judge } from './judge.ts'
import type { Wallet } from './wallets.ts'
import type { ChoiceResult, Job, JobStatus, OrderResult, PaidStep, Quote, ReviewResult, SearchResult, Session, TestResult, UnderstandResult } from '../shared/api.ts'
import { findProduct, reviewScore } from '../shared/catalog.ts'
import { AGENT, FEE, REVIEW_PRICE, STRANGER_PRICE, needsApproval, type Policies, type Reviewed, type Search } from '../shared/shop.ts'

/** A refusal the visitor can be told about. */
export class Refusal extends Error {}
/** This app's own no to a seller outside the rules, for wallets that have no policy at Privy. */
class NotApproved extends Refusal {}
/** The wallet already has a job under way, for example in another tab. */
export class Busy extends Refusal {}
/** The step is for a job that a newer one has taken over from. */
export class Replaced extends Refusal {}
/** How long a payment with no answer is looked for before it may be tried again. */
const UNSURE_MS = 60_000
const refusedByPrivy = (error: unknown) => /policy_violation/.test(String((error as Error | undefined)?.message))

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
type Step = 'start' | 'understood' | 'searched' | 'reviewed' | 'chosen' | 'ordered' | 'paid' | 'declined'
type Sent = { recipient: Address; cents: number; block: bigint; at: number }
type Run = {
  id: string; at: number; agent: Agent; policies: Policies; job: string; likes: string[]; step: Step; shortlist: string[]; products: Reviewed[]; pick: Reviewed | null
  /** The agent was let go. It is kept, so what it paid can still be asked for. */
  over: boolean
  /** Nothing more can come of it: nothing to go on, or nothing in the price range. */
  stuck: boolean
  paid: Pick<JobStatus, 'reviews' | 'order' | 'fee' | 'tips'>
  /** Payments sent with no answer. */
  unsure: Partial<Record<PaidStep, Sent>>
}
type Agent = ReturnType<typeof createAgent>

/** Pays only pathUSD on the test network, and never more than its budget in total. Network fees come on top. */
function createAgent(account: LocalAccount, client: TempoClient, fetch: Fetch, budgetCents: number) {
  const budget = Budget.create({ total: { network: `eip155:${CHAIN_ID}`, asset: PATH_USD, amount: centsToUnits(budgetCents) } })
  const mppx = Mppx.create({
    polyfill: false,
    fetch: fetch as typeof globalThis.fetch,
    methods: [tempo.charge({ account, getClient: () => client, allowedChainIds: [CHAIN_ID], currencies: [PATH_USD], feeToken: PATH_USD, mode: 'pull' })],
    authorize: budget,
  })
  return { mppx, left: () => unitsToCents(budget.remaining().amount) }
}

export class Visitor {
  readonly wallet: Wallet
  #client: TempoClient
  #fetch: Fetch
  #approved: Address[]
  /** Who else checks the seller: a policy at Privy, or only this app. */
  #guard: 'privy' | 'app'
  /** Keeps the wallet's list of jobs. */
  #remember: (job: Job) => void
  #run: Run | undefined
  #queue: Promise<unknown> = Promise.resolve()

  /** `approved` are the only addresses this app lets the wallet pay. */
  constructor(wallet: Wallet, client: TempoClient, fetch: Fetch, approved: Address[], guard: 'privy' | 'app', remember: (job: Job) => void = () => {}) {
    this.#remember = remember
    this.#approved = approved
    this.#guard = guard
    this.wallet = wallet
    this.#client = client
    this.#fetch = fetch
  }

  /** One action at a time, so a double click cannot pay twice. */
  exclusive<T>(action: () => Promise<T>): Promise<T> {
    const result = this.#queue.then(action)
    this.#queue = result.catch(() => {})
    return result
  }

  /** The agent gets the budget less its fee, so the fee can never be spent on anything else. */
  async start(policies: Policies, job: string, replace = false): Promise<Session> {
    const last = this.#run
    // A second tab must not take over a job without saying so.
    if (!replace && last && !last.over && !last.stuck && !['ordered', 'paid', 'declined'].includes(last.step)) throw new Busy('A job is already under way on this wallet, in another tab or from before you reloaded.')
    if (last) last.over = true
    const holdings = await this.holdings()
    const run: Run = { id: randomUUID(), at: Date.now(), agent: createAgent(this.wallet.account, this.#client, this.#fetch, policies.budget - FEE), policies, job, likes: [], step: 'start', shortlist: [], products: [], pick: null, over: false, stuck: false, paid: { tips: [] }, unsure: {} }
    this.#run = run
    return { ...holdings, left: policies.budget - FEE, job: run.id }
  }

  /** Every step names its job, so a page left behind cannot act on a newer one. */
  check(id: unknown) {
    if (!this.#run || this.#run.id !== id) throw new Replaced('This job was replaced by another one, for example in a second tab. Nothing was paid from here.')
  }

  /** The request only says what to look for. The spend policies were set separately and nothing here can change them. */
  async understand(judge?: () => Judge | undefined): Promise<UnderstandResult> {
    const run = this.#active('start')
    const read = await understand(run.job, judge?.())
    run.likes = read.likes
    if (read.likes.length) run.step = 'understood'
    else run.stuck = true
    return read
  }

  /** Takes the agent's permission away at once. The answer waits for a payment that was already on its way. Without an ID it ends whichever job there is. */
  async end(id?: unknown): Promise<JobStatus | { replaced?: boolean }> {
    const run = this.#run
    if (!run) return {}
    // A page left behind can stop its own job only, which is over already.
    if (id !== undefined && run.id !== id) return { replaced: true }
    run.over = true
    await this.#queue
    return this.#snapshot(run)
  }

  #record({ id, at, pick, likes, paid }: Run) {
    const payments = [paid.reviews?.payment, paid.order?.payment, paid.fee?.payment, ...paid.tips].filter((p) => p !== undefined)
    this.#remember({ id, at, likes, present: paid.order ? pick!.name : null, cents: payments.reduce((sum, p) => sum + p.cents, 0), txUrl: (paid.order?.payment ?? payments.at(-1))?.txUrl })
  }

  #snapshot({ id, pick, paid, unsure }: Run): JobStatus {
    return { job: id, product: pick?.name ?? null, ...paid, unsure: Object.keys(unsure) as PaidStep[] }
  }

  /** What was paid, looking on the network for anything that got no answer. */
  async status(): Promise<JobStatus> {
    const run = this.#run!
    for (const step of Object.keys(run.unsure) as PaidStep[]) await this.#look(run, step)
    return this.#snapshot(run)
  }

  async #look(run: Run, step: PaidStep) {
    const sent = run.unsure[step]!
    const known = [run.paid.reviews, run.paid.order, run.paid.fee].flatMap((r) => (r ? [r.payment.txUrl] : [])).concat(run.paid.tips.map((t) => t.txUrl))
    const payment = await findPayment(this.#client, this.wallet.account.address, sent.recipient, sent.cents, sent.block, known)
    if (!payment) {
      // Long enough that it is not going to arrive.
      if (Date.now() - sent.at > UNSURE_MS) delete run.unsure[step]
      return
    }
    delete run.unsure[step]
    const technical = `The answer to this payment was lost. Found it on the network:\n  ${payment.txUrl.split('/').pop()}`
    const left = run.agent.left()
    if (step === 'reviews') {
      // The seller was paid, so the scores are owed.
      const products = run.shortlist.map((id) => ({ ...findProduct(id)!, score: reviewScore(id) }))
      run.products = products
      run.step = 'reviewed'
      run.paid.reviews = { products, payment, left, technical }
    } else {
      run.step = step === 'order' ? 'ordered' : 'paid'
      run.paid[step] = { payment, left, technical }
    }
    this.#record(run)
  }

  /** Never pays for the same step twice: a repeat gets the first answer back. */
  async #once<K extends PaidStep>(step: K, pay: (sending: (recipient: Address, cents: number) => Promise<void>, run: Run) => Promise<NonNullable<JobStatus[K]>>): Promise<NonNullable<JobStatus[K]>> {
    const run = this.#run
    if (!run) this.#active()
    const job = run!
    if (job.unsure[step]) {
      await this.#look(job, step)
      if (job.unsure[step]) throw new Refusal('Still checking whether that went through. Try again in a minute.')
    }
    if (job.paid[step]) return job.paid[step] as NonNullable<JobStatus[K]>
    let sent: Sent | undefined
    try {
      const result = await pay(async (recipient, cents) => { sent = { recipient, cents, block: await getBlockNumber(this.#client, { cacheTime: 0 }), at: Date.now() } }, job)
      job.paid[step] = result as JobStatus[K]
      this.#record(job)
      return result
    } catch (error) {
      // A no from the rules means nothing was sent. Anything else after sending leaves it open.
      if (sent && !refusedByPrivy(error) && (error as Error).name !== 'PaymentLimitExceededError') job.unsure[step] = sent
      throw error
    }
  }

  /** The last step of a job, and only after a present was bought. Paid from the part of the budget held back for it. */
  payFee = () => this.#once('fee', async (sending, run) => {
    this.#active('ordered')
    const { payment, technical } = await this.#pay('POST', '/agent/fee', FEE, { agent: createAgent(this.wallet.account, this.#client, this.#fetch, FEE), sending })
    run.step = 'paid'
    return { payment, left: run.agent.left(), technical }
  })

  /** Really tries to pay a seller outside the rules. Its own small budget makes sure the seller is the only thing wrong with it. */
  async breakRule(): Promise<TestResult> {
    this.#active()
    const agent = createAgent(this.wallet.account, this.#client, this.#fetch, STRANGER_PRICE)
    try {
      // Goes past this app's own check, so that a wallet with a policy is seen to refuse by itself.
      await this.#pay('POST', '/bargainbarn/order', STRANGER_PRICE, { agent, unchecked: this.#guard === 'privy' })
    } catch (error) {
      const refusedBy = error instanceof NotApproved ? 'app' : refusedByPrivy(error) ? 'privy' : undefined
      if (!refusedBy) throw error
      const why = refusedBy === 'privy' ? "This app would refuse this seller too. For this test it asked the wallet anyway:\nrefused by Privy, which guards the wallet's key:\n  RPC request denied due to policy violation" : 'Refused by this app, before the wallet was asked:\n  this seller is not on the list of approved addresses'
      return { refusedBy, technical: `POST /bargainbarn/order\n\n402 Payment Required, $${STRANGER_PRICE / 100}\n\n${why}` }
    }
    console.error('A payment outside the rules went through. Check the wallet policy.')
    throw new Refusal('That payment went through, so the rule didn\'t hold. Please tell the site owner.')
  }

  async balance() {
    const { address } = this.wallet.account
    const { amount } = await Actions.token.getBalance(this.#client, { account: address, token: PATH_USD })
    return { address, cents: unitsToCents(amount) }
  }

  async holdings() {
    const { address } = this.wallet.account
    const balance = await Actions.token.getBalance(this.#client, { account: address, token: PATH_USD })
    return { address, balance: Math.floor(Number(balance.formatted)).toLocaleString('en-US') }
  }

  /** Looking through the shop is free, so nothing is signed here. */
  async search(): Promise<SearchResult> {
    const run = this.#active('understood')
    const path = `/marlow/search?likes=${run.likes.join(',')}&budget=${run.policies.budget}`
    const response = await this.#fetch(`http://localhost/vendors${path}`)
    if (!response.ok) throw new Error(`Search failed: ${response.status}`)
    const found = (await response.json()) as Search
    run.shortlist = found.shortlist.map((p) => p.id)
    run.stuck = !found.shortlist.length
    run.step = 'searched'
    return { ...found, technical: `GET ${path}\n\n200 OK, no payment needed\n  ${found.total} products, ${found.matched} suit them, ${found.inRange} in range\n  ${found.shortlist.length} shortlisted` }
  }

  #compare() {
    const { shortlist } = this.#active('searched')
    if (!shortlist.length) throw new Refusal('Nothing fits your budget.')
    return `/star-reviews/compare?ids=${shortlist.join(',')}`
  }

  quoteReviews = () => this.#quote('GET', this.#compare())

  payReviews = () => this.#once('reviews', async (sending, run) => {
    const path = this.#compare()
    const paid = await this.#pay<{ products: Reviewed[] }>('GET', path, REVIEW_PRICE, { sending })
    run.products = paid.body.products
    run.step = 'reviewed'
    return { products: paid.body.products, payment: paid.payment, left: run.agent.left(), technical: paid.technical }
  })

  /** Choosing costs the visitor nothing and signs nothing. */
  async choose(judge?: () => Judge | undefined): Promise<ChoiceResult> {
    const run = this.#active('reviewed')
    const choice = await choose(run.job, run.products, judge?.())
    run.pick = choice.pick
    run.step = 'chosen'
    return choice
  }

  quoteOrder = () => this.#quote('POST', `/marlow/order/${this.#picked().id}`)

  /** An approval names the present and the price it was given for, and counts for nothing else. */
  payOrder(approved: boolean, productId: unknown, price: unknown) {
    const run = this.#run
    const pick = run?.pick
    if (run && pick && (productId !== pick.id || price !== pick.price)) return Promise.reject(new Refusal('That approval was for something else, so nothing was paid.'))
    return this.#once('order', async (sending, run) => {
      this.#active('chosen')
      const product = this.#picked()
      if (needsApproval(run.policies, product.price) && !approved) throw new Refusal('This purchase needs your approval first.')
      const { payment, technical } = await this.#pay('POST', `/marlow/order/${product.id}`, product.price, { sending })
      run.step = 'ordered'
      return { payment, left: run.agent.left(), technical }
    })
  }

  /** The visitor's no. After this the job cannot pay the shop. */
  async decline() {
    this.#active('chosen').step = 'declined'
    return {}
  }

  /** The visitor picks the amount and presses the button, so there is nothing more to approve. */
  async tip(cents: number): Promise<OrderResult> {
    const run = this.#active()
    const { payment, technical } = await this.#pay('POST', `/agent/tip/${cents}`, cents)
    run.paid.tips.push(payment)
    this.#record(run)
    return { payment, left: run.agent.left(), technical }
  }

  #active(step?: Run['step']): Run {
    if (!this.#run || this.#run.over) throw new Refusal(`You let ${AGENT} go, so she cannot spend. Hire her again to go on.`)
    if ((step && this.#run.step !== step)) throw new Refusal('This step is out of order. Start over to try again.')
    return this.#run
  }

  #picked(): Reviewed {
    const { pick } = this.#active('chosen')
    if (!pick) throw new Refusal('Nothing fits your budget.')
    return pick
  }

  async #prepare(method: string, path: string, agent = this.#active().agent) {
    const prepared = await agent.mppx.prepareRequest(`http://localhost/vendors${path}`, { method }, { requirePayment: true })
    const { amount, currency, recipient } = prepared.payment.challenge.request as { amount: string; currency: string; recipient: string }
    const technical = `${method} ${path}\n\n402 Payment Required\nWWW-Authenticate: Payment method="tempo"\n  amount ${unitsToCents(BigInt(amount)) / 100} pathUSD (${currency})\n  recipient ${recipient}\n  chain ${CHAIN_ID}, Tempo testnet`
    return { payment: prepared.payment, recipient, cents: unitsToCents(BigInt(amount)), technical }
  }

  async #quote(method: string, path: string): Promise<Quote> {
    const { cents, technical } = await this.#prepare(method, path)
    return { cents, technical }
  }

  // Asks for the price again when paying, because an offer expires while a visitor thinks about it.
  async #pay<T>(method: string, path: string, expectedCents: number, { agent, sending, unchecked }: { agent?: Agent; sending?: (recipient: Address, cents: number) => Promise<void>; unchecked?: boolean } = {}) {
    const { payment, cents, recipient } = await this.#prepare(method, path, agent)
    if (cents !== expectedCents) throw new Refusal(`The price changed, so ${AGENT} did not pay.`)
    // Every wallet gets this check. A wallet with a policy at Privy checks again by itself.
    if (!unchecked && !this.#approved.some((address) => isAddressEqual(address, recipient as Address))) throw new NotApproved('That seller is not one you approved.')
    // The agent may have been let go while the seller was naming its price.
    this.#active()
    await sending?.(recipient as Address, cents)
    const response = await payment.pay()
    if (!response.ok) throw new Error(`Payment not accepted: ${response.status}`)
    const { reference } = Receipt.fromResponse(response)
    return {
      body: (await response.json()) as T,
      payment: { cents, txUrl: `${EXPLORER}/tx/${reference}` },
      technical: `${method} ${path}\nAuthorization: Payment <signed by ${this.wallet.account.address}>\n\n200 OK\nPayment-Receipt: success\n  transaction ${reference}`,
    }
  }
}
