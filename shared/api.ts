import type { Payment, Reviewed, Search } from './shop.ts'

export type SearchResult = Search & { technical: string }

/** What the agent took the request to mean: up to three kinds of thing the person likes. */
export type UnderstandResult = { likes: string[]; by: 'claude' | 'rule'; technical: string }
/** `job` names this job, and every later step has to name it too. */
export type Session = { address: string; balance: string; left: number; job: string }
/** A step that costs money. */
export type PaidStep = 'reviews' | 'order' | 'fee'
/** What the server knows was paid on a job, for a page that missed an answer. */
export type JobStatus = {
  /** Which job this is about, and the present it picked, so that a page never shows another job's payments as its own. */
  job: string
  product: string | null
  reviews?: ReviewResult; order?: OrderResult; fee?: OrderResult
  tips: Payment[]
  /** Sent to the network, with no word yet on whether it arrived. */
  unsure: PaidStep[]
}
/** What the visitor's wallet holds right now. */
export type Balance = { address: string; cents: number }
export type Paid = { who: string; cents: number; txUrl?: string }
export type Quote = { cents: number; technical: string }
export type ReviewResult = { products: Reviewed[]; payment: Payment; left: number; technical: string }
/** Which present the agent settled on, and whether Claude or the app's fixed rule decided. */
export type ChoiceResult = { pick: Reviewed | null; by: 'claude' | 'rule'; reason: string; technical: string }
export type OrderResult = { payment: Payment; left: number; technical: string }
export type Kept = { address: string; balance: string; returning: boolean }
/** Who said no to a seller outside the rules: the wallet's own policy at Privy, or this app. */
export type Guard = 'privy' | 'app'
export type TestResult = { refusedBy: Guard; technical: string }
/** The agent's own wallet, shared by every visitor. */
export type AgentWallet = { address: string; cents: number; jobs: number }
export type Config = { keepAppId: string | null; guard: Guard }
/** `busy`: the wallet already has a job under way. */
/** One job the visitor hired for, as the wallet lists it. It holds no words the visitor typed. */
export type Job = { id: string; at: number; present: string | null; likes: string[]; cents: number; txUrl?: string }
export type ApiError = { error: string; busy?: boolean; replaced?: boolean }
