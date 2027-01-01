// One job from start to finish with no network: the real sellers name their prices and the agent really signs,
// while the reply to a signed payment is made up, so that it can also go missing.
import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeAbiParameters, encodeEventTopics, parseAbiItem, type Address } from 'viem'
import { createTempoClient, type TempoClient } from '../server/chain.ts'
import { findProduct, reviewScore } from '../shared/catalog.ts'
import { createLedger } from '../server/ledger.ts'
import { createVendors } from '../server/vendors.ts'
import { Busy, Replaced, Visitor } from '../server/visitor.ts'
import { localWallets } from '../server/wallets.ts'

const STRANGER = '0x000000000000000000000000000000000000dEaD'
const event = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 amount)')

async function rig({ approve }: { approve?: 'none' } = {}) {
  const wallets = localWallets()
  const wallet = await wallets.create()
  const ledger = createLedger()
  /** What happens to the next signed payment to this path. `lost`: it goes through and the reply does not arrive. */
  const fault: { path?: string; kind?: 'lost' | 'fail' } = {}
  const signed: string[] = []
  const chain: unknown[] = []
  const answers: Record<string, unknown> = {
    eth_blockNumber: '0x1', eth_chainId: '0xa5bf', eth_call: `0x${'0'.repeat(58)}0f4240`, eth_estimateGas: '0x5208',
    eth_maxPriorityFeePerGas: '0x1', eth_getBlockByNumber: { baseFeePerGas: '0x1', number: '0x1', timestamp: '0x1', transactions: [] },
  }
  const client = { ...createTempoClient(), request: async ({ method }: { method: string }) => {
    if (method === 'eth_getLogs') return chain
    if (method in answers) return answers[method]
    throw Object.assign(new Error(`no ${method}`), { code: -32601 })
  } } as unknown as TempoClient
  const vendors = createVendors({ recipients: wallets.recipients, stranger: STRANGER, ledger, client, secretKey: 's'.repeat(40) })
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init)
    const url = new URL(request.url)
    const path = url.pathname.replace('/vendors', '')
    if (!request.headers.get('authorization')) return vendors.fetch(new Request(new URL(path + url.search, url), request))
    signed.push(path)
    const hash = `0x${signed.length.toString(16).padStart(64, '0')}`
    const faulty = fault.path && path.startsWith(fault.path) ? fault.kind : undefined
    if (faulty) fault.path = undefined
    if (faulty === 'fail') return new Response('no', { status: 500 })
    if (faulty === 'lost') {
      const [to, cents] = path.startsWith('/agent') ? [wallets.recipients.agent, 50] : path.startsWith('/marlow') ? [wallets.recipients.shop, price] : [wallets.recipients.reviews, 5]
      chain.push({ topics: encodeEventTopics({ abi: [event], args: { from: wallet.account.address, to: to as Address } }), data: encodeAbiParameters([{ type: 'uint256' }], [BigInt(cents as number) * 10_000n]), blockNumber: '0x1', transactionHash: hash, logIndex: '0x0' })
      throw new TypeError('the connection dropped')
    }
    const receipt = { method: 'tempo', reference: hash, status: 'success', timestamp: new Date(0).toISOString() }
    const products = path.startsWith('/star-reviews') ? url.searchParams.get('ids')!.split(',').map((id) => ({ ...findProduct(id)!, score: reviewScore(id) })) : []
    return new Response(JSON.stringify({ products }), { headers: { 'payment-receipt': Buffer.from(JSON.stringify(receipt)).toString('base64url') } })
  }
  const approved = approve === 'none' ? [] : Object.values(wallets.recipients)
  const visitor = new Visitor(wallet, client, fetch, approved, 'privy', (job) => ledger.remember(wallet.account.address, job))
  let price = 0
  const policies = { budget: 10000, askAbove: 0 }
  /** Up to the price of the chosen present, waiting to be paid. */
  const shop = async () => {
    const { job } = await visitor.start(policies, 'She loves coffee and yoga.')
    await visitor.understand()
    await visitor.search()
    await visitor.payReviews()
    const { pick } = await visitor.choose()
    price = pick!.price
    return { job, pick: pick! }
  }
  return { visitor, fault, signed, shop, policies, history: () => ledger.history(wallet.account.address) }
}

test('an approval counts only for the present, price and job it was given for', async () => {
  const { visitor, shop, policies, signed } = await rig()
  const first = await shop()
  await assert.rejects(visitor.payOrder(true, first.pick.id, first.pick.price + 1), /something else/)
  await assert.rejects(visitor.payOrder(true, 'another-present', first.pick.price), /something else/)
  // A second tab does not take over without saying so, and once it has, the first one can do nothing.
  await assert.rejects(visitor.start(policies, 'He loves running.'), Busy)
  await visitor.start(policies, 'He loves running.', true)
  assert.throws(() => visitor.check(first.job), /replaced/)
  await assert.rejects(visitor.payOrder(true, first.pick.id, first.pick.price))
  assert.equal(signed.filter((p) => p.startsWith('/marlow')).length, 0)
})

test('a payment whose reply is lost is found on the network and not made twice', async () => {
  const { visitor, fault, signed, shop, history } = await rig()
  const { pick } = await shop()
  Object.assign(fault, { path: '/marlow', kind: 'lost' })
  await assert.rejects(visitor.payOrder(true, pick.id, pick.price))
  const status = await visitor.status()
  assert.equal(status.order?.payment.cents, pick.price)
  assert.deepEqual(status.unsure, [])
  await visitor.payOrder(true, pick.id, pick.price)
  assert.equal(signed.filter((p) => p.startsWith('/marlow')).length, 1)
  assert.deepEqual([history()[0].present, history()[0].cents], [pick.name, 5 + pick.price])
})

test('after a no, the shop cannot be paid', async () => {
  const { visitor, shop, signed, policies } = await rig()
  const { pick } = await shop()
  await visitor.decline()
  await assert.rejects(visitor.payOrder(true, pick.id, pick.price), /out of order/)
  assert.equal(signed.filter((p) => p.startsWith('/marlow')).length, 0)
  // A declined job does not hold up the next one.
  await visitor.start(policies, 'She loves coffee.')
})

test('a fee that fails can be paid again without buying again', async () => {
  const { visitor, fault, signed, shop, history } = await rig()
  const { pick } = await shop()
  await visitor.payOrder(true, pick.id, pick.price)
  Object.assign(fault, { path: '/agent/fee', kind: 'fail' })
  await assert.rejects(visitor.payFee())
  assert.equal((await visitor.status()).order?.payment.cents, pick.price)
  assert.equal(history()[0].present, pick.name)
  // No transfer has shown up, so it stays open for a minute before it may be sent again.
  await assert.rejects(visitor.payFee(), /Still checking/)
  const later = Date.now
  Date.now = () => later() + 61_000
  try {
    await visitor.payFee()
  } finally {
    Date.now = later
  }
  assert.equal(signed.filter((p) => p.startsWith('/marlow')).length, 1)
  assert.equal(history()[0].cents, 5 + pick.price + 50)
})

test('this app checks the seller even where Privy checks it too', async () => {
  const { visitor, signed, policies } = await rig({ approve: 'none' })
  await visitor.start(policies, 'She loves coffee.')
  await visitor.understand()
  await visitor.search()
  await assert.rejects(visitor.payReviews(), /not one you approved/)
  assert.deepEqual(signed, [])
})

test('an old tab learns that its job was replaced, and cannot stop or claim the newer one', async () => {
  const { visitor, shop, policies } = await rig()
  const first = await shop()
  const second = await visitor.start(policies, 'He loves running.', true)
  assert.throws(() => visitor.check(first.job), Replaced)
  assert.deepEqual(await visitor.end(first.job), { replaced: true })
  assert.doesNotThrow(() => visitor.check(second.job))
  const all = await visitor.end() as { job: string; product: string | null }
  assert.deepEqual([all.job, all.product], [second.job, null])
})
