import { CATALOG, MAX_PRICE, type Product } from './catalog.ts'

// Prices are in cents.
export type Payment = { cents: number; txUrl: string }

/** The demo's two sellers. Their wallets are what the visitor's rules allow. */
export const SHOP = 'Marlow & Co'
export const REVIEWS = 'Star Reviews'

/** What the agent charges for a job. Held back from the budget and paid last, and only if it bought a present. */
/** The name the shopping agent goes by. */
export const AGENT = 'Eve'
export const FEE = 50
export const REVIEW_PRICE = 5
export const BUDGETS = [1000, 4000, 10000, 20000]
export const TIPS = [10, 100, 500]
/** What Bargain Barn asks. It is not one of the visitor's sellers, so it should never be paid. */
export const STRANGER_PRICE = 500

/** The visitor's spend policies. `askAbove`: the agent asks before buying anything dearer than this. 0 means every time, null means never. */
export type Policies = { budget: number; askAbove: number | null }
export const needsApproval = ({ askAbove }: Pick<Policies, 'askAbove'>, price: number) => askAbove !== null && price > askAbove

/** Ready-made requests. Picking one fills the box, and the visitor can change it. */
export const TEMPLATES = [
  { id: 'birthday', label: 'Birthday', job: 'Find a birthday present for my girlfriend. She loves coffee, yoga and reading.' },
  { id: 'anniversary', label: 'Anniversary', job: 'Find an anniversary present for my husband. He loves cooking, running and music.' },
  { id: 'christmas', label: 'Christmas', job: 'Find a Christmas present for my dad. He loves gardening, grilling and gadgets.' },
] as const
export const JOB_MAX = 200
/** What the visitor typed, on one line and without control or invisible characters. Null if there is nothing to go on, or too much. */
export const cleanJob = (text: unknown) => {
  if (typeof text !== 'string') return null
  const job = text.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(/\s+/g, ' ').trim()
  return job.length >= 3 && job.length <= JOB_MAX ? job : null
}

/** The kinds of thing the shop sells, with words that point to each. */
const WORDS: Record<string, RegExp> = {
  coffee: /\b(coffee|espresso|latte|barista|caffeine)/,
  yoga: /\b(yoga|pilates|meditat|stretching)/,
  reading: /\b(read|book|novel|poet|librar)/,
  cooking: /\b(cook|bak(e|es|ing)\b|kitchen|chef|food)/,
  running: /\b(run(s|ning|ner)?\b|jog|marathon)/,
  music: /\b(music|vinyl|song|guitar|ukulele|concert|headphone)/,
  gardening: /\b(garden|plants?\b|flowers?\b)/,
  grilling: /\b(grill|bbq|barbecue|smoker)/,
  gadgets: /\b(gadget|tech|electronic|computer)/,
  travel: /\b(travel|trips?\b|holiday|vacation|backpack|hik(e|es|ing)\b)/,
  pets: /\b(pets?\b|dogs?\b|cats?\b|pupp|kitten)/,
  art: /\b(arts?\b|paint|draw|sketch|craft|pottery|embroider|calligraph)/,
  games: /\b(games?\b|gaming|chess|puzzle|cards\b)/,
  skincare: /\b(skin|bath|spa\b|beauty|pamper|relax|shav)/,
}
export const CATEGORIES = Object.keys(WORDS)
export const MAX_LIKES = 3

/** The app's own reading of a request, used without Claude: the first few kinds of thing it mentions. */
export function readRequest(job: string): string[] {
  const text = job.toLowerCase()
  return CATEGORIES
    .flatMap((category) => { const at = text.search(WORDS[category]); return at < 0 ? [] : [{ category, at }] })
    .sort((a, b) => a.at - b.at)
    .slice(0, MAX_LIKES)
    .map((found) => found.category)
}
export const likesText = (likes: readonly string[]) => (likes.length < 2 ? likes.join('') : `${likes.slice(0, -1).join(', ')} and ${likes.at(-1)}`)

const SHORTLIST = 6
export type Search = {
  /** How many products there are, how many suit the person, and how many of those are also in the price range. */
  total: number; matched: number; inRange: number
  low: number; high: number
  shortlist: Product[]
}

/** The dearest and cheapest present the search looks at. Room is kept for the fee and the review check. */
export const priceRange = (budget: number) => {
  const high = Math.min(budget - FEE - REVIEW_PRICE, MAX_PRICE)
  return { low: Math.floor(high * 0.4 / 100) * 100, high }
}

/**
 * The shop's free search, as a fixed rule. A present should use a fair part of the budget,
 * so very cheap items are left out. Then the bestsellers for each thing the person likes.
 */
export function searchShop(likes: readonly string[], budget: number): Search {
  const { low, high } = priceRange(budget)
  const matched = CATALOG.filter((p) => likes.includes(p.category))
  const inRange = matched.filter((p) => p.price >= low && p.price <= high)
  const each = Math.ceil(SHORTLIST / Math.max(likes.length, 1))
  const shortlist = likes.flatMap((like) => inRange.filter((p) => p.category === like).sort((a, b) => b.sold - a.sold || a.id.localeCompare(b.id)).slice(0, each)).slice(0, SHORTLIST)
  return { total: CATALOG.length, matched: matched.length, inRange: inRange.length, low, high, shortlist }
}

export type Reviewed = Product & { score: number }
/** The agent's choice: the best review score on the shortlist, and the cheaper one on a tie. */
export const pickBest = (reviewed: Reviewed[]): Reviewed | null => [...reviewed].sort((a, b) => b.score - a.score || a.price - b.price)[0] ?? null

export const money = (cents: number) => '$' + (cents % 100 === 0 && cents >= 1000 ? (cents / 100).toFixed(0) : (cents / 100).toFixed(2))
