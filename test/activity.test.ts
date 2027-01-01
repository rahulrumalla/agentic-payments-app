import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { encodeAbiParameters, encodeEventTopics, parseAbiItem, type Address } from 'viem'
import { findPayment } from '../server/activity.ts'
import { createTempoClient, type TempoClient } from '../server/chain.ts'
import { createLedger } from '../server/ledger.ts'
import { localWallets } from '../server/wallets.ts'

const { recipients } = localWallets()
const me = '0x1111111111111111111111111111111111111111'
const event = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 amount)')
const log = (to: Address, cents: number, block: number) => ({
  topics: encodeEventTopics({ abi: [event], args: { from: me, to } }),
  data: encodeAbiParameters([{ type: 'uint256' }], [BigInt(cents) * 10_000n]),
  blockNumber: `0x${block.toString(16)}`, transactionHash: `0x${block.toString(16).padStart(64, '0')}`, logIndex: '0x0',
})

test('a lost payment is found by its amount, and one already counted is not taken twice', async () => {
  const client = { ...createTempoClient(), request: async () => [log(recipients.shop, 4600, 10), log(recipients.shop, 4600, 20)] } as unknown as TempoClient
  const first = (await findPayment(client, me, recipients.shop, 4600, 5n, []))!
  assert.match(first.txUrl, /\/tx\/0x0+a$/)
  assert.match((await findPayment(client, me, recipients.shop, 4600, 5n, [first.txUrl]))!.txUrl, /0x0+14$/)
  assert.equal(await findPayment(client, me, recipients.shop, 4700, 5n, []), undefined)
})

test('a wallet\'s jobs are listed newest first and survive a restart', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'jobs-')), 'agent.json')
  const ledger = createLedger(file)
  const job = { id: 'a', at: 1, present: null, likes: ['coffee'], cents: 5 }
  ledger.remember(me, job)
  ledger.remember(me, { ...job, id: 'b', at: 2 })
  ledger.remember(me, { ...job, present: 'Scale', cents: 4655 })
  assert.deepEqual(createLedger(file).history(me).map((j) => [j.id, j.cents]), [['b', 5], ['a', 4655]])
  assert.deepEqual(createLedger(file).history(recipients.shop), [])
})
