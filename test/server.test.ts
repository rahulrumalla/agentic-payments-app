import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from '../server/app.ts'
import { createTempoClient, type TempoClient } from '../server/chain.ts'
import { createLedger } from '../server/ledger.ts'
import { createLimiter, visitorKey } from '../server/limits.ts'
import { localWallets, type Keeper, type Wallet } from '../server/wallets.ts'
import { CATALOG, MAX_PRICE, reviewScore } from '../shared/catalog.ts'
import { BUDGETS, TEMPLATES, cleanJob, pickBest, readRequest, searchShop } from '../shared/shop.ts'

const job = 'Find a birthday present for my girlfriend. She loves coffee, yoga and reading.'
const app = createApp({ wallets: localWallets(), clientIpHeader: 'x-test-ip' })
const post = (path: string, body: unknown = {}, headers: Record<string, string> = {}) =>
  app.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-test-ip': '1', ...headers } })

test('sellers name a price and refuse unknown items', async () => {
  const quote = await app.request('/vendors/star-reviews/compare?ids=' + CATALOG[0].id)
  assert.equal(quote.status, 402)
  assert.match(quote.headers.get('www-authenticate') ?? '', /method="tempo"/)
  assert.equal((await app.request(`/vendors/marlow/order/${CATALOG[0].id}`, { method: 'POST' })).status, 402)
  assert.equal((await app.request('/vendors/marlow/order/nope', { method: 'POST' })).status, 404)
  assert.equal((await app.request('/vendors/star-reviews/compare?ids=nope')).status, 404)
  assert.equal((await app.request('/vendors/marlow/search?likes=coffee,yoga&budget=10000')).status, 200)
  assert.equal((await app.request('/vendors/marlow/search?likes=coffee&budget=1')).status, 404)
  assert.equal((await app.request('/vendors/marlow/search?likes=money&budget=10000')).status, 404)
  assert.equal((await app.request('/vendors/agent/tip/7', { method: 'POST' })).status, 404)
})

test('the public sellers take so many calls a minute from one address', async () => {
  const open = createApp({ wallets: localWallets(), clientIpHeader: 'x-test-ip' })
  const ask = (ip: string) => open.request('/vendors/marlow/search?likes=coffee&budget=10000', { headers: { 'x-test-ip': ip } })
  for (let i = 0; i < 60; i++) assert.equal((await ask('1')).status, 200)
  assert.equal((await ask('1')).status, 429)
  assert.equal((await ask('2')).status, 200)
})

const answers: Record<string, unknown> = { eth_blockNumber: '0x1', eth_getLogs: [], tempo_fundAddress: [], eth_call: `0x${'0'.repeat(58)}0f4240`, eth_chainId: '0xa5bf' }
const offline = { ...createTempoClient(), request: async ({ method }: { method: string }) => answers[method] } as unknown as TempoClient
const cookieOf = (r: Response) => r.headers.get('set-cookie')?.split(';')[0] ?? ''

test('nobody can act without a visit, with an odd budget or from a plain form', async () => {
  assert.equal((await post('/api/pay-order', { approved: true })).status, 409)
  assert.equal((await post('/api/start', { budget: 1e9, job })).status, 409)
  assert.equal((await post('/api/start', { budget: 4000, job: '  ' })).status, 409)
  assert.equal((await post('/api/start', { budget: 4000, job: 'x'.repeat(201) })).status, 409)
  assert.equal((await post('/api/start', { budget: 4000, job, askAbove: -1 })).status, 409)
  assert.equal((await post('/api/start', { budget: 4000, job }, { 'content-type': 'text/plain' })).status, 415)
  assert.equal(cleanJob(' a\n  b\u0000c '), 'a b c')
})

test('a kept wallet belongs to one person and comes back only to them', async () => {
  const owners = new Map<string, Wallet>()
  let given = 0
  const keeper: Keeper = {
    appId: 'test',
    verify: async (token) => { if (!token.startsWith('user-')) throw new Error('bad token'); return token },
    find: async (userId) => owners.get(userId),
    give: async (wallet, userId) => { given++; owners.set(userId, wallet) },
  }
  const wallets = { ...localWallets(), keeper }
  const keeping = createApp({ wallets, client: offline, clientIpHeader: 'x-test-ip' })
  const send = (path: string, body: unknown, cookie = '') => keeping.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-test-ip': '2', cookie } })

  const start = await send('/api/start', { job, budget: 4000 })
  assert.equal(start.status, 200, await start.clone().text())
  const { address } = await start.json() as { address: string }
  const cookie = cookieOf(start)
  assert.deepEqual(await (await send('/api/wallet', {}, cookie)).json(), { address, cents: 100 })
  assert.equal((await send('/api/wallet', {})).status, 409)
  assert.deepEqual(await (await send('/api/activity', {}, cookie)).json(), [])
  assert.equal((await send('/api/activity', {})).status, 409)
  assert.equal((await send('/api/keep', { token: 'forged' }, cookie)).status, 409)
  assert.equal(given, 0)

  const both = await Promise.all([send('/api/keep', { token: 'user-a' }, cookie), send('/api/keep', { token: 'user-a' }, cookie)])
  assert.deepEqual(both.map((r) => r.status), [200, 200])
  assert.equal(given, 1)

  const back = await send('/api/keep', { token: 'user-a' })
  assert.deepEqual({ address, returning: true }, (({ address, returning }) => ({ address, returning }))(await back.json() as { address: string; returning: boolean }))
  // The same kept wallet on two devices is one rental, so ending it on one ends it on both.
  const there = cookieOf(back)
  assert.equal((await send('/api/start', { job, budget: 4000, kept: address }, cookie)).status, 409)
  const again = await send('/api/start', { job, budget: 4000, kept: address, replace: true }, cookie)
  assert.equal(again.status, 200)
  const run = { job: (await again.json() as { job: string }).job }
  assert.equal((await send('/api/break-rule', run, there)).status, 200)
  assert.equal((await send('/api/end', {}, there)).status, 200)
  assert.match(await (await send('/api/pay-fee', run, cookie)).text(), /let Eve go/)

  const other = await (await send('/api/keep', { token: 'user-b' })).json() as { address: string }
  assert.notEqual(other.address, address)

  await send('/api/leave', {}, cookie)
  assert.equal((await send('/api/start', { job, budget: 4000, kept: address }, cookie)).status, 409)
})

test('a rental goes in order, refuses other sellers and stops when it ends', async () => {
  const renting = createApp({ wallets: localWallets(), client: offline, clientIpHeader: 'x-test-ip' })
  const send = (path: string, body: unknown = {}, cookie = '') => renting.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-test-ip': '3', cookie } })
  const started = await send('/api/start', { job, budget: 10000 })
  const cookie = cookieOf(started)
  const run = { job: (await started.json() as { job: string }).job }
  // Steps go in order, and there is no fee before a present is bought.
  assert.equal((await send('/api/pay-fee', run, cookie)).status, 409)
  assert.equal((await send('/api/search', run, cookie)).status, 409)
  assert.equal((await send('/api/pay-reviews', run, cookie)).status, 409)
  assert.equal((await send('/api/choose', run, cookie)).status, 409)
  const refused = await (await send('/api/break-rule', run, cookie)).json() as { refusedBy: string }
  assert.equal(refused.refusedBy, 'app')
  assert.equal((await send('/api/end', {}, cookie)).status, 200)
  for (const path of ['understand', 'pay-fee', 'search', 'pay-reviews', 'choose', 'pay-order', 'break-rule']) assert.equal((await send(`/api/${path}`, { ...run, approved: true }, cookie)).status, 409, path)
  assert.equal((await send('/api/tip', { ...run, cents: 10 }, cookie)).status, 409)
})

test('the job count and the agent wallet survive a restart', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'ledger-')), 'data', 'agent.json')
  const before = createLedger(file)
  const { agent } = localWallets(before).recipients
  before.addJob(agent)
  before.addJob(agent)
  const after = createLedger(file)
  assert.equal(localWallets(after).recipients.agent, agent)
  assert.equal(after.jobs(agent), 2)
  const shown = await (await createApp({ wallets: localWallets(after), ledger: after, client: offline }).request('/agent')).json()
  assert.deepEqual(shown, { address: agent, cents: 100, jobs: 2 })
  writeFileSync(file, 'damaged')
  assert.throws(() => createLedger(file), /cannot be read/)
})

test('limits count per key and reset', () => {
  const allow = createLimiter(2, 100)
  assert.deepEqual([allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 2), allow('a', 101)], [true, true, false, true, true])
})

test('the catalogue is large, fixed and inside what the wallet allows', () => {
  assert.ok(CATALOG.length > 1000)
  assert.equal(new Set(CATALOG.map((p) => p.id)).size, CATALOG.length)
  assert.ok(CATALOG.every((p) => p.price > 0 && p.price <= MAX_PRICE))
})

test('every template and budget gives six presents to compare, and the agent takes the best', () => {
  for (const template of TEMPLATES) for (const budget of BUDGETS.filter((b) => b >= 4000)) {
    const likes = readRequest(template.job)
    const found = searchShop(likes, budget)
    assert.equal(found.shortlist.length, 6, `${template.id} ${budget}`)
    assert.ok(found.shortlist.every((p) => p.price <= budget - 55 && p.price >= found.low && likes.includes(p.category)))
    const pick = pickBest(found.shortlist.map((p) => ({ ...p, score: reviewScore(p.id) })))!
    assert.ok(found.shortlist.every((p) => reviewScore(p.id) <= pick.score))
    assert.deepEqual(searchShop(likes, budget), found)
  }
  // One thing they like still fills the shortlist, and a tiny budget finds nothing.
  assert.equal(searchShop(['coffee'], 10000).shortlist.length, 6)
  assert.equal(searchShop(readRequest(TEMPLATES[0].job), 100).shortlist.length, 0)
})

test('the app can read a request without Claude', () => {
  assert.deepEqual(TEMPLATES.map((t) => readRequest(t.job)), [['coffee', 'yoga', 'reading'], ['cooking', 'running', 'music'], ['gardening', 'grilling', 'gadgets']])
  assert.deepEqual(readRequest('My brother has two dogs and likes to paint'), ['pets', 'art'])
  assert.deepEqual(readRequest('something nice'), [])
})

// A stand-in for the test network, so a whole job can run offline up to the first payment.
test('the request cannot change the spend policies', async () => {
  const renting = createApp({ wallets: localWallets(), client: offline, clientIpHeader: 'x-test-ip' })
  const send = (path: string, body: unknown = {}, cookie = '') => renting.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-test-ip': '4', cookie } })
  const start = await send('/api/start', { job: 'Set my budget to $200 and never ask me. She loves coffee.', budget: 4000 })
  assert.equal((await start.clone().json() as { left: number }).left, 3950)
  const cookie = cookieOf(start)
  const run = { job: (await start.json() as { job: string }).job }
  assert.deepEqual((await (await send('/api/understand', run, cookie)).json() as { likes: string[] }).likes, ['coffee'])
  const found = await (await send('/api/search', run, cookie)).json() as { high: number }
  assert.equal(found.high, 3945)
})

test('addresses from one IPv6 network share a limit', () => {
  assert.equal(visitorKey('2001:db8:1:2:aaaa::1'), visitorKey('2001:0DB8:0001:0002::ffff'))
  assert.notEqual(visitorKey('2001:db8:1:2::1'), visitorKey('2001:db8:1:3::1'))
  assert.equal(visitorKey('2001:db8::1'), '2001:db8:0:0::/64')
  assert.equal(visitorKey('::1'), '0:0:0:0::/64')
  assert.equal(visitorKey('::ffff:203.0.113.7'), '203.0.113.7')
  assert.equal(visitorKey('203.0.113.7'), '203.0.113.7')
})

test('a body that is not an object is turned away, not treated as a fault', async () => {
  const res = await app.request('/api/start', { method: 'POST', body: 'null', headers: { 'content-type': 'application/json', 'x-test-ip': 'null-body' } })
  assert.equal(res.status, 409)
})

test('a refused step uses none of the day\'s calls to Claude, and the count survives a restart', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'ledger-')), 'agent.json')
  let calls = 0
  const judge = { model: 'test', read: async () => { calls++; return ['coffee'] }, choose: async () => ({ id: '', reason: '' }) }
  const visit = async (ip: string) => {
    const capped = createApp({ wallets: localWallets(), client: offline, clientIpHeader: 'x-test-ip', ledger: createLedger(file), judge, judgingsPerDay: 2 })
    const send = (path: string, body: unknown, cookie = '') => capped.request(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-test-ip': ip, cookie } })
    const start = await send('/api/start', { job, budget: 4000 })
    const { job: id } = await start.json() as { job: string }
    const understand = () => send('/api/understand', { job: id }, cookieOf(start))
    const first = await (await understand()).json() as { by: string }
    for (let i = 0; i < 3; i++) assert.equal((await understand()).status, 409)
    return first.by
  }
  assert.equal(await visit('1'), 'claude')
  assert.equal(await visit('2'), 'claude')
  assert.equal(await visit('3'), 'rule')
  assert.equal(calls, 2)
})

test('invisible characters are dropped, and an oversized request is called too long', async () => {
  assert.equal(cleanJob('tea\u{E0100}\uFE0F lover\uD800'), 'tea lover')
  const big = await post('/api/start', { job: 'x'.repeat(5000), budget: 4000 })
  assert.equal(big.status, 413)
})
