import { parseAbiItem, type Address } from 'viem'
import { getLogs } from 'viem/actions'
import { EXPLORER, PATH_USD, unitsToCents, type TempoClient } from './chain.ts'

const transfer = parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 amount)')

/**
 * Looks on the network for one payment whose answer never came back: this amount, from this wallet,
 * to this seller, since the block it was sent at. `known` are payments already counted.
 */
export async function findPayment(client: TempoClient, from: Address, to: Address, cents: number, since: bigint, known: string[]) {
  const logs = await getLogs(client, { address: PATH_USD, event: transfer, args: { from, to }, fromBlock: since, toBlock: 'latest' })
  const log = logs.find((l) => unitsToCents(l.args.amount!) === cents && !known.includes(`${EXPLORER}/tx/${l.transactionHash}`))
  return log ? { cents, txUrl: `${EXPLORER}/tx/${log.transactionHash}` } : undefined
}
