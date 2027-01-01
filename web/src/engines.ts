import type { ApiError, ChoiceResult, JobStatus, OrderResult, Quote, ReviewResult, SearchResult, Session, TestResult, UnderstandResult } from '../../shared/api.ts'
import type { Policies } from '../../shared/shop.ts'

/** A step that moved money, with the link to see it. */
export type Settled<T> = Omit<T, 'payment'> & { payment: { cents: number; txUrl?: string } }

/** The steps of a job. */
export type Engine = {
  /** `replace`: stop a job that is under way elsewhere and start this one. */
  start(policies: Policies, job: string, kept?: string, replace?: boolean): Promise<Session | null>
  understand(): Promise<UnderstandResult>
  search(): Promise<SearchResult>
  quoteReviews(): Promise<Quote>
  payReviews(): Promise<Settled<ReviewResult>>
  choose(): Promise<ChoiceResult>
  quoteOrder(): Promise<Quote>
  /** The approval names the present and price it is for. */
  payOrder(approved: boolean, product: { id: string; price: number }): Promise<Settled<OrderResult>>
  decline(): Promise<unknown>
  /** What was really paid, asked when an answer went missing. */
  status(): Promise<JobStatus>
  /** Paid last, and only after a present was bought. */
  payFee(): Promise<Settled<OrderResult>>
  tip(cents: number): Promise<Settled<OrderResult>>
  breakRule(): Promise<{ refusedBy: TestResult['refusedBy']; technical: string }>
  /** After this the agent cannot spend any more. `all` also ends a job started elsewhere on this wallet. */
  /** `replaced`: a newer job is running, and this page's own is over already. */
  end(all?: boolean): Promise<JobStatus | { replaced?: boolean }>
}

/** Its message is written for the visitor. */
export class EngineError extends Error {
  /** The wallet already has a job under way. */
  busy: boolean
  /** A newer job has taken over from this one. */
  replaced: boolean
  constructor(message: string, { busy = false, replaced = false } = {}) { super(message); this.busy = busy; this.replaced = replaced }
}

export const messageOf = (error: unknown) => (error instanceof EngineError ? error.message : 'Something went wrong. Please try again.')

export async function post<T>(path: string, body: unknown = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60_000) })
  } catch {
    throw new EngineError('The app could not be reached. Check your connection and try again.')
  }
  const answer = (await response.json().catch(() => null)) as (T & Partial<ApiError>) | null
  if (!response.ok || !answer) throw new EngineError(answer?.error ?? 'Something went wrong. Please try again.', answer ?? {})
  return answer
}

/** Real payments on the test network. Another way to pay would be another engine. */
export const createEngine = (): Engine => {
  let job: string | undefined
  const step = <T>(path: string, body: object = {}) => post<T>(path, { ...body, job })
  return {
    async start(policies, request, kept, replace) {
      const session = await post<Session>('start', { ...policies, job: request, kept, replace })
      job = session.job
      return session
    },
    understand: () => step('understand'),
    search: () => step('search'),
    quoteReviews: () => step('quote-reviews'),
    payReviews: () => step('pay-reviews'),
    choose: () => step('choose'),
    quoteOrder: () => step('quote-order'),
    payOrder: (approved, { id, price }) => step('pay-order', { approved, product: id, price }),
    decline: () => step('decline'),
    payFee: () => step('pay-fee'),
    status: () => step('status'),
    tip: (cents) => step('tip', { cents }),
    breakRule: () => step('break-rule'),
    // A page that never got a job has nothing of its own to end.
    end: async (all) => {
      if (!all && !job) return {}
      const answer = await post<JobStatus | { replaced?: boolean }>('end', all ? {} : { job })
      // Ending everything may answer for a newer job, whose payments are not this page's.
      return 'job' in answer && answer.job !== job ? {} : answer
    },
  }
}
