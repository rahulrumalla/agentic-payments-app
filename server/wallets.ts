import { PrivyClient } from '@privy-io/node'
import { createViemAccount } from '@privy-io/node/viem'
import type { Address, LocalAccount } from 'viem'
import { generatePrivateKey, privateKeyToAccount, privateKeyToAddress } from 'viem/accounts'
import { createLedger, type Ledger } from './ledger.ts'
import type { Recipients } from './policy.ts'

export type Wallet = { id: string; account: LocalAccount }

/** Lets a signed-in visitor own a wallet, while the agent keeps its limited permission to pay. */
export type Keeper = {
  appId: string
  /** Checks a sign-in and returns the visitor's ID with Privy. */
  verify: (token: string) => Promise<string>
  /** The wallet this person already keeps, if any. */
  find: (userId: string) => Promise<Wallet | undefined>
  /** From here on only the person can change the wallet or move money freely. This cannot be undone by the app. */
  give: (wallet: Wallet, userId: string) => Promise<void>
}

/** Privy checks every payment against the wallet's rules. Local wallets have none, so the app checks instead. */
export type Wallets = { kind: 'privy' | 'local'; recipients: Recipients; create: () => Promise<Wallet>; keeper?: Keeper }

/** Keys in memory and new seller addresses on every start. For development without a Privy account. */
export const localWallets = (ledger: Ledger = createLedger()): Wallets => {
  const address = () => privateKeyToAddress(generatePrivateKey())
  return {
    kind: 'local',
    recipients: { reviews: address(), shop: address(), agent: ledger.localAgent(address) },
    create: async () => {
      const account = privateKeyToAccount(generatePrivateKey())
      return { id: account.address, account }
    },
  }
}

export const walletsFromEnv = (env = process.env, ledger?: Ledger): Wallets => {
  const names = ['PRIVY_APP_ID', 'PRIVY_APP_SECRET', 'PRIVY_POLICY_ID', 'REVIEWS_ADDRESS', 'SHOP_ADDRESS', 'TIPS_ADDRESS'] as const
  const missing = names.filter((name) => !env[name])
  if (missing.length === names.length && env.NODE_ENV !== 'production') return localWallets(ledger)
  if (missing.length) throw new Error(`Missing settings: ${missing.join(', ')}. Run "npm run setup:privy" to get them.`)
  const privy = new PrivyClient({ appId: env.PRIVY_APP_ID!, appSecret: env.PRIVY_APP_SECRET! })
  const policyId = env.PRIVY_POLICY_ID!
  const { AGENT_SIGNER_ID: signerId, AGENT_SIGNER_KEY: signerKey } = env
  if (!!signerId !== !!signerKey) throw new Error('Set both AGENT_SIGNER_ID and AGENT_SIGNER_KEY, or neither. "npm run setup:keep" writes them.')
  // The agent signs with its own key, which still works after the visitor becomes the owner.
  const open = (id: string, address: string): Wallet => ({
    id,
    account: createViemAccount(privy, {
      walletId: id,
      address: address as Address,
      ...(signerKey ? { authorizationContext: { authorization_private_keys: [signerKey] } } : {}),
    }) as LocalAccount,
  })
  const keeper: Keeper | undefined = signerId ? {
    appId: env.PRIVY_APP_ID!,
    verify: async (token) => (await privy.utils().auth().verifyAccessToken(token)).user_id,
    find: async (userId) => {
      for await (const wallet of privy.wallets().list({ user_id: userId, chain_type: 'ethereum' })) {
        if (wallet.additional_signers.some((signer) => signer.signer_id === signerId)) return open(wallet.id, wallet.address)
      }
    },
    give: async (wallet, userId) => {
      await privy.wallets().update(wallet.id, {
        owner: { user_id: userId },
        // The rules move from the wallet to the agent, so they limit the agent and not the owner.
        policy_ids: [],
        additional_signers: [{ signer_id: signerId, override_policy_ids: [policyId] }],
      })
    },
  } : undefined
  return {
    kind: 'privy',
    keeper,
    recipients: { reviews: env.REVIEWS_ADDRESS as Address, shop: env.SHOP_ADDRESS as Address, agent: env.TIPS_ADDRESS as Address },
    create: async () => {
      const wallet = await privy.wallets().create({ chain_type: 'ethereum', policy_ids: [policyId] })
      return open(wallet.id, wallet.address)
    },
  }
}
