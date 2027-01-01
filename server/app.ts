import { randomBytes, randomUUID } from 'node:crypto'
import { serveStatic } from '@hono/node-server/serve-static'
import { getConnInfo } from '@hono/node-server/conninfo'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { compress } from 'hono/compress'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { secureHeaders } from 'hono/secure-headers'
import { Actions } from 'viem/tempo'
import { PATH_USD, createTempoClient, unitsToCents, type TempoClient } from './chain.ts'
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts'
import { createLedger, type Ledger } from './ledger.ts'
import type { Judge } from './judge.ts'
import { createLimiter, visitorKey } from './limits.ts'
import { createVendors } from './vendors.ts'
import { Busy, Refusal, Replaced, Visitor } from './visitor.ts'
import type { Wallet, Wallets } from './wallets.ts'
import type { AgentWallet, Config, Kept } from '../shared/api.ts'
import { AGENT, BUDGETS, JOB_MAX, TIPS, cleanJob } from '../shared/shop.ts'

const HOUR = 3_600_000
const VISIT_MS = 2 * HOUR

type Options = {
  wallets: Wallets
  /** Without one, the job count is forgotten when the app stops. */
  ledger?: Ledger
  client?: TempoClient
  /** An AI model that picks the present. Without one, the review scores decide. */
  judge?: Judge
  secretKey?: string
  production?: boolean
  /** Header the host sets to the visitor's address. Only for hosts that overwrite what the visitor sends. */
  clientIpHeader?: string
  walletsPerHourPerVisitor?: number
  walletsPerDay?: number
  /** Each one costs the owner of the API key a little, so they are capped. */
  judgingsPerDayPerVisitor?: number
  judgingsPerDay?: number
}

export function createApp({ wallets, ledger = createLedger(), client = createTempoClient(), secretKey = randomBytes(32).toString('hex'), production = false, clientIpHeader, walletsPerHourPerVisitor = 5, walletsPerDay = 300, judge, judgingsPerDayPerVisitor = 20, judgingsPerDay = 100 }: Options) {
  // Nobody holds the key to this address. Payments to it are meant to be refused.
  const stranger = privateKeyToAddress(generatePrivateKey())
  // Every open page asks for the agent's balance, so they share one answer for a moment.
  let balance: { at: number; cents: Promise<number> } | undefined
  const paidAgent = async <T>(payment: Promise<T>) => {
    try { return await payment } finally { balance = undefined }
  }
  const vendors = createVendors({ recipients: wallets.recipients, stranger, ledger, client, secretKey })
  const visitors = new Map<string, { visitor: Visitor; expiresAt: number }>()
  const walletsByIp = createLimiter(walletsPerHourPerVisitor, HOUR)
  const walletsTotal = createLimiter(walletsPerDay, 24 * HOUR)
  const judgingByIp = createLimiter(judgingsPerDayPerVisitor, 24 * HOUR)
  const callsByIp = createLimiter(120, 60_000)
  // The sellers are public, and checking a payment costs a call to the network.
  const vendorCallsByIp = createLimiter(60, 60_000)
  /** Empty when the app is called without a network connection, as the tests do. */
  const connection = (c: Context) => { try { return getConnInfo(c).remote.address } catch { return undefined } }
  const ip = (c: Context) => visitorKey((clientIpHeader && c.req.header(clientIpHeader)) || connection(c) || 'unknown')

  const app = new Hono()
  app.use(secureHeaders({ contentSecurityPolicy: {
    defaultSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", 'data:'],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    // Signing in to keep a wallet talks to Privy.
    ...(wallets.keeper ? { connectSrc: ["'self'", 'https://auth.privy.io', 'https://*.rpc.privy.systems'], frameSrc: ['https://auth.privy.io'], childSrc: ['https://auth.privy.io'] } : {}),
  } }))

  const current = (c: Context) => {
    const found = visitors.get(getCookie(c, 'visit') ?? '')
    return found && found.expiresAt > Date.now() ? found.visitor : undefined
  }
  const newcomer = async (c: Context) => {
    if (!walletsByIp(ip(c))) throw new Refusal("You've started several test wallets. Please try again in an hour.")
    if (!walletsTotal('all')) throw new Refusal('Today\'s test wallets are used up. Please come back tomorrow.')
    const wallet = await wallets.create()
    await Actions.faucet.fundSync(client, { account: wallet.account.address, timeout: 30_000 })
    return admit(c, wallet)
  }
  const admit = (c: Context, wallet: Wallet) => {
    // A kept wallet open on two devices has one rental, so ending it on either one ends it.
    const open = [...visitors.values()].find((v) => v.expiresAt > Date.now() && v.visitor.wallet.id === wallet.id)?.visitor
    const visitor = open ?? new Visitor(wallet, client, async (input, init) => {
      const request = new Request(input, init)
      return vendors.fetch(new Request(request.url.replace('/vendors', ''), request))
    }, Object.values(wallets.recipients), wallets.kind === 'privy' ? 'privy' : 'app', (job) => ledger.remember(wallet.account.address, job))
    for (const [id, v] of visitors) if (v.expiresAt <= Date.now()) visitors.delete(id)
    const id = randomUUID()
    visitors.set(id, { visitor, expiresAt: Date.now() + VISIT_MS })
    setCookie(c, 'visit', id, { httpOnly: true, sameSite: 'Strict', secure: production, path: '/api', maxAge: VISIT_MS / 1000 })
    return visitor
  }

  const api = new Hono()
  api.use(bodyLimit({ maxSize: 4096 }))
  api.use(async (c, next) => {
    if (!callsByIp(ip(c))) return c.json({ error: 'Too many requests. Please wait a minute.' }, 429)
    // A page on another site cannot send this content type without permission.
    if (!c.req.header('content-type')?.startsWith('application/json')) return c.json({ error: 'Send JSON.' }, 415)
    await next()
  })
  // Valid JSON that is not an object, such as `null`, counts as nothing sent.
  const body = async (c: Context): Promise<Record<string, unknown>> => {
    const sent: unknown = await c.req.json().catch(() => null)
    return sent && typeof sent === 'object' ? (sent as Record<string, unknown>) : {}
  }
  const act = <T>(action: (visitor: Visitor, input: Record<string, unknown>, c: Context) => Promise<T>) => async (c: Context) => {
    const visitor = current(c)
    if (!visitor) throw new Refusal('Your session has ended, possibly because the app restarted. Start over to continue.')
    const input = await body(c)
    return c.json(await visitor.exclusive(() => action(visitor, input, c)) as object)
  }
  // Not in the queue, so the menu answers while the agent is working.
  api.post('/wallet', async (c) => {
    const visitor = current(c)
    if (!visitor) throw new Refusal('Your session has ended.')
    return c.json(await visitor.balance())
  })
  api.post('/activity', async (c) => {
    const visitor = current(c)
    if (!visitor) throw new Refusal('Your session has ended.')
    return c.json(ledger.history(visitor.wallet.account.address).slice(0, 4))
  })
  api.post('/start', async (c) => {
    const { budget, askAbove, kept, job: wanted, replace } = await body(c)
    const job = cleanJob(wanted)
    if (!job) throw new Refusal(`Tell ${AGENT} what to look for, in up to ${JOB_MAX} characters.`)
    if (!BUDGETS.includes(budget as number)) throw new Refusal('Pick one of the budgets shown.')
    // Left out, the agent asks every time.
    const ask = askAbove === undefined ? 0 : askAbove
    if (ask !== null && !(Number.isInteger(ask) && (ask as number) >= 0 && (ask as number) <= Math.max(...BUDGETS))) throw new Refusal('Pick when the agent should ask you.')
    const here = current(c)
    // Never swap a kept wallet for a new one without saying so.
    if (kept && here?.wallet.account.address !== kept) throw new Refusal('Your session has ended. Reload the page to get your wallet back.')
    const visitor = here ?? (await newcomer(c))
    return c.json(await visitor.exclusive(() => visitor.start({ budget: budget as number, askAbove: ask as number | null }, job, replace === true)))
  })
  // Each use of Claude costs the owner of its key, so past the cap the app's own rules take over.
  // Asked only when Claude is about to be called, so a step that is refused uses up nothing.
  // The day's total is kept in the ledger, so a restart does not hand out a new one.
  const allowed = (c: Context) => () => (judge && judgingByIp(ip(c)) && ledger.spendJudging(judgingsPerDay) ? judge : undefined)
  // Steps name their job, and are checked when their turn comes.
  const step = <T>(action: (visitor: Visitor, input: Record<string, unknown>, c: Context) => Promise<T>) => act((v, input, c) => { v.check(input.job); return action(v, input, c) })
  api.post('/understand', step((v, _input, c) => v.understand(allowed(c))))
  api.post('/search', step((v) => v.search()))
  api.post('/quote-reviews', step((v) => v.quoteReviews()))
  api.post('/pay-reviews', step((v) => v.payReviews()))
  api.post('/choose', step((v, _input, c) => v.choose(allowed(c))))
  api.post('/quote-order', step((v) => v.quoteOrder()))
  api.post('/pay-order', step((v, input) => v.payOrder(input.approved === true, input.product, input.price)))
  api.post('/decline', step((v) => v.decline()))
  api.post('/pay-fee', step((v) => paidAgent(v.payFee())))
  // Queued, so the answer comes after a payment that is still on its way.
  api.post('/status', step((v) => v.status()))
  api.post('/tip', step((v, input) => {
    if (!TIPS.includes(input.cents as number)) throw new Refusal('Pick one of the tips shown.')
    return paidAgent(v.tip(input.cents as number))
  }))
  api.post('/break-rule', step((v) => v.breakRule()))
  // Not in the queue, so that it also stops steps still waiting there. Without a job it ends whichever there is.
  api.post('/end', async (c) => {
    const { job } = await body(c)
    return c.json((await current(c)?.end(job)) ?? {})
  })
  api.post('/keep', async (c) => {
    const { keeper } = wallets
    const { token } = await body(c)
    if (!keeper || typeof token !== 'string') throw new Refusal('Keeping a wallet is not available here.')
    const userId = await keeper.verify(token).catch(() => { throw new Refusal('Your sign-in has expired. Please sign in again.') })
    // One kept wallet per person: signing in again brings the same one back.
    const kept = await keeper.find(userId)
    const here = current(c)
    if (kept) {
      const visitor = here?.wallet.id === kept.id ? here : admit(c, kept)
      return c.json({ ...(await visitor.holdings()), returning: true } satisfies Kept)
    }
    const visitor = here ?? (await newcomer(c))
    await visitor.exclusive(async () => {
      // A second request may have been waiting while the first one handed the wallet over.
      if (!(await keeper.find(userId))) await keeper.give(visitor.wallet, userId)
    })
    return c.json({ ...(await visitor.holdings()), returning: false } satisfies Kept)
  })
  api.post('/leave', (c) => {
    visitors.delete(getCookie(c, 'visit') ?? '')
    deleteCookie(c, 'visit', { path: '/api' })
    return c.json({})
  })
  api.onError((error, c) => {
    if (error instanceof HTTPException && error.status === 413) return c.json({ error: 'That request is too long.' }, 413)
    if (error instanceof Replaced) return c.json({ error: error.message, replaced: true }, 409)
    if (error instanceof Busy) return c.json({ error: error.message, busy: true }, 409)
    if (error instanceof Refusal) return c.json({ error: error.message }, 409)
    if (error.name === 'PaymentLimitExceededError') return c.json({ error: `That's more than ${AGENT} has left.` }, 409)
    console.error(error)
    return c.json({ error: "The test network didn't respond as expected. Please try again." }, 502)
  })

  app.get('/health', (c) => c.json({ ok: true, wallets: wallets.kind }))
  app.get('/config', (c) => c.json({ keepAppId: wallets.keeper?.appId ?? null, guard: wallets.kind === 'privy' ? 'privy' : 'app' } satisfies Config))
  const agentCents = () => {
    if (!balance || Date.now() - balance.at > 1000) {
      const cents = Actions.token.getBalance(client, { account: wallets.recipients.agent, token: PATH_USD }).then((b) => unitsToCents(b.amount))
      cents.catch(() => { balance = undefined })
      balance = { at: Date.now(), cents }
    }
    return balance.cents
  }
  app.get('/agent', async (c) => {
    const address = wallets.recipients.agent
    try {
      return c.json({ address, cents: await agentCents(), jobs: ledger.jobs(address) } satisfies AgentWallet)
    } catch {
      return c.json({ error: "The test network didn't respond." }, 502)
    }
  })
  app.route('/api', api)
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))
  // The same sellers, open to any agent that brings its own test money. The app's own
  // agent reaches them directly, so this limit is only for callers from outside.
  app.use('/vendors/*', async (c, next) => {
    if (!vendorCallsByIp(ip(c))) return c.json({ error: 'Too many requests. Please wait a minute.' }, 429)
    await next()
  })
  app.route('/vendors', vendors)
  app.use(compress())
  app.use('/assets/*', async (c, next) => {
    await next()
    // The build names each of these files after its contents, so a browser can keep it.
    if (c.res.ok) c.header('cache-control', 'public, max-age=31536000, immutable')
  })
  app.use(serveStatic({ root: './dist' }))
  return app
}
