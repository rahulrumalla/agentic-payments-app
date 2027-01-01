import { Hono } from 'hono'
import { Mppx, Store, tempo } from 'mppx/server'
import type { Address } from 'viem'
import { CHAIN_ID, PATH_USD, centsToAmount, type TempoClient } from './chain.ts'
import type { Ledger } from './ledger.ts'
import type { Recipients } from './policy.ts'
import { findProduct, reviewScore } from '../shared/catalog.ts'
import { BUDGETS, FEE, REVIEW_PRICE, STRANGER_PRICE, TIPS, CATEGORIES, MAX_LIKES, searchShop } from '../shared/shop.ts'

/** The agent, the review service, the shop, and one seller the visitor never approved. Each answers 402 with its price until the request carries a payment. */
export function createVendors({ recipients, stranger, ledger, client, secretKey }: { recipients: Recipients; stranger: Address; ledger: Ledger; client: TempoClient; secretKey: string }) {
  const seller = (realm: string, recipient: Address) => {
    const mppx = Mppx.create({
      secretKey,
      realm,
      methods: [tempo.charge({ currencies: [PATH_USD], recipient, testnet: true, getClient: () => client, store: Store.memory() })],
    })
    return async (request: Request, cents: number, description: string, answer: () => unknown) => {
      const result = await mppx.charge({ amount: centsToAmount(cents), chainId: CHAIN_ID, description })(request)
      return result.status === 402 ? result.challenge : result.withReceipt(Response.json(answer()))
    }
  }
  const reviews = seller('star-reviews', recipients.reviews)
  const shop = seller('marlow-and-co', recipients.shop)
  const agent = seller('shopping-agent', recipients.agent)
  const bargainBarn = seller('bargain-barn', stranger)

  return new Hono()
    .post('/agent/fee', (c) => agent(c.req.raw, FEE, 'One shopping job', () => { ledger.addJob(recipients.agent); return { rented: true } }))
    .get('/marlow/search', (c) => {
      const likes = (c.req.query('likes') ?? '').split(',')
      const known = likes.length <= MAX_LIKES && likes.every((like) => CATEGORIES.includes(like))
      const budget = Number(c.req.query('budget'))
      return known && BUDGETS.includes(budget) ? c.json(searchShop(likes, budget)) : c.json({ error: 'No such search' }, 404)
    })
    .get('/star-reviews/compare', (c) => {
      const ids = (c.req.query('ids') ?? '').split(',')
      const products = ids.map(findProduct).filter((p) => p !== undefined)
      if (products.length !== ids.length || ids.length > 6) return c.json({ error: 'No such products' }, 404)
      return reviews(c.req.raw, REVIEW_PRICE, 'Review scores for a shortlist', () => ({ products: products.map((p) => ({ ...p, score: reviewScore(p.id) })) }))
    })
    .post('/marlow/order/:id', (c) => {
      const product = findProduct(c.req.param('id'))
      return product ? shop(c.req.raw, product.price, product.name, () => ({ ordered: product.name })) : c.json({ error: 'No such product' }, 404)
    })
    .post('/bargainbarn/order', (c) => bargainBarn(c.req.raw, STRANGER_PRICE, 'Mystery present', () => ({ ordered: true })))
    .post('/agent/tip/:cents', (c) => {
      const cents = Number(c.req.param('cents'))
      return TIPS.includes(cents) ? agent(c.req.raw, cents, 'Tip', () => ({ thanks: true })) : c.json({ error: 'No such tip' }, 404)
    })
}
