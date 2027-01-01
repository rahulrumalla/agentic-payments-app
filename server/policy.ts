import type { PrivyClient } from '@privy-io/node'
import type { Address } from 'viem'
import { CHAIN_ID, PATH_USD, centsToUnits } from './chain.ts'
import { MAX_PRICE } from '../shared/catalog.ts'
import { FEE, REVIEW_PRICE, TIPS } from '../shared/shop.ts'

type PolicyCreateParams = Parameters<ReturnType<PrivyClient['policies']>['create']>[0]
export type Recipients = { reviews: Address; shop: Address; agent: Address }

// MPP pays with `transferWithMemo`, not plain `transfer`, so the rules have to name it.
const abi = [
  {
    type: 'function' as const,
    name: 'transferWithMemo',
    stateMutability: 'nonpayable' as const,
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' },
      { name: 'memo', type: 'bytes32' },
    ],
    outputs: [],
  },
]

const allow = (name: string, to: Address, maxCents: number) => ({
  name,
  method: 'eth_signTransaction' as const,
  action: 'ALLOW' as const,
  conditions: [
    { field_source: 'ethereum_transaction' as const, field: 'chain_id' as const, operator: 'eq' as const, value: String(CHAIN_ID) },
    { field_source: 'ethereum_transaction' as const, field: 'to' as const, operator: 'eq' as const, value: PATH_USD },
    { field_source: 'ethereum_calldata' as const, field: 'function_name', abi, operator: 'eq' as const, value: 'transferWithMemo' },
    { field_source: 'ethereum_calldata' as const, field: 'transferWithMemo.to', abi, operator: 'eq' as const, value: to },
    { field_source: 'ethereum_calldata' as const, field: 'transferWithMemo.amount', abi, operator: 'lte' as const, value: `0x${centsToUnits(maxCents).toString(16)}` },
  ],
})

/** What a visitor's wallet may sign. Privy denies everything else. */
export const visitorPolicy = ({ reviews, shop, agent }: Recipients): PolicyCreateParams => ({
  version: '1.0',
  name: 'Visitor wallets, Tempo testnet',
  chain_type: 'ethereum',
  rules: [
    allow('Pay for a review check', reviews, REVIEW_PRICE),
    allow('Buy one present', shop, MAX_PRICE),
    // One rule for both, because both go to the same wallet.
    allow('Pay the agent its fee or a tip', agent, Math.max(FEE, ...TIPS)),
  ],
})
