import { createClient, http } from 'viem'
import { tempoModerato } from 'viem/chains'

// Test network only. Nothing in this app reads a network from its settings.
export const CHAIN_ID = tempoModerato.id
export const PATH_USD = '0x20c0000000000000000000000000000000000000' as const
export const DECIMALS = 6
export const EXPLORER = 'https://explore.testnet.tempo.xyz'

const chain = { ...tempoModerato, feeToken: PATH_USD }
export const createTempoClient = () => createClient({ chain, transport: http(undefined, { timeout: 15_000 }) })
export type TempoClient = ReturnType<typeof createTempoClient>

/** pathUSD has 6 decimals, so one cent is 10,000 units. */
export const centsToUnits = (cents: number) => BigInt(cents) * 10_000n
export const unitsToCents = (units: bigint) => Number(units / 10_000n)
export const centsToAmount = (cents: number) => (cents / 100).toFixed(2)
