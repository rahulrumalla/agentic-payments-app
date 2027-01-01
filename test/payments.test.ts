// The three cases where a page had lost track of a payment.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createEngine, EngineError } from '../web/src/engines.ts'
import { findOut } from '../web/src/payments.ts'
import type { JobStatus } from '../shared/api.ts'

/** Answers the page's requests to the server. */
const serve = (answers: Record<string, unknown>, status = 200) => {
  globalThis.fetch = (async (url: string) => new Response(JSON.stringify(answers[url.replace('/api/', '')]), { status })) as typeof fetch
}
const order = { payment: { cents: 7300, txUrl: 'tx' }, left: 0, technical: '' }
const status: JobStatus = { job: 'mine', product: 'Coffee scale', tips: [], unsure: [] }

test('letting the agent go from an old tab does not take over the newer job\'s payments', async () => {
  const engine = createEngine()
  serve({ start: { job: 'mine' } })
  await engine.start({ budget: 10000, askAbove: 0 }, 'coffee')
  serve({ end: { ...status, job: 'newer', order } })
  assert.deepEqual(await engine.end(true), {})
  serve({ end: { ...status, order } })
  assert.equal(((await engine.end(true)) as JobStatus).order?.payment.cents, 7300)
})

test('a payment can still be found after Stop, when the server can be reached again', async () => {
  let calls = 0
  const found = await findOut(async () => { if (!calls++) throw new EngineError('away'); return { ...status, order } }, 'order', async () => {})
  assert.deepEqual(found, order)
})

test('a replaced job says so, and is not asked about over and over', async () => {
  const engine = createEngine()
  serve({ 'pay-order': { error: 'This job was replaced.', replaced: true } }, 409)
  await assert.rejects(engine.payOrder(true, { id: 'a', price: 1 }), (e: EngineError) => e.replaced)
  let calls = 0
  await assert.rejects(findOut(async () => { calls++; throw new EngineError('replaced', { replaced: true }) }, 'order', async () => {}), /can't check/)
  assert.equal(calls, 1)
})
