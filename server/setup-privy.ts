// Run once per Privy app. Creates the sellers' and the agent's wallets and the visitor policy, then prints the settings to save.
import { PrivyClient } from '@privy-io/node'
import type { Address } from 'viem'
import { visitorPolicy } from './policy.ts'

const { PRIVY_APP_ID: appId, PRIVY_APP_SECRET: appSecret } = process.env
if (!appId || !appSecret) throw new Error('Set PRIVY_APP_ID and PRIVY_APP_SECRET first.')
const privy = new PrivyClient({ appId, appSecret })
const wallet = async (display_name: string) =>
  (await privy.wallets().create({ chain_type: 'ethereum', display_name })).address as Address

const [reviews, shop, agent] = await Promise.all([wallet('Demo: Star Reviews'), wallet('Demo: Marlow & Co'), wallet('Demo: the agent')])
const policy = await privy.policies().create(visitorPolicy({ reviews, shop, agent }))
console.log(`PRIVY_POLICY_ID=${policy.id}\nREVIEWS_ADDRESS=${reviews}\nSHOP_ADDRESS=${shop}\nTIPS_ADDRESS=${agent}`)
