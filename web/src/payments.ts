// What the page concludes about a payment whose answer went missing. No React here, so it can be tested.
import type { JobStatus, PaidStep } from '../../shared/api.ts'
import { EngineError } from './engines.ts'

const GONE = "This job was replaced by another one, so I can't check whether that payment went through. All payments in your wallet shows what was paid."

/**
 * Asks the server what happened. The result if it was paid, null if it was not, and undefined if there is no telling yet.
 * `wait` is awaited before each try, and may throw to give up.
 */
export async function findOut<K extends PaidStep>(status: () => Promise<JobStatus>, step: K, wait: (tries: number) => Promise<void>) {
  for (let tries = 0; tries < 6; tries++) {
    await wait(tries)
    try {
      const answer = await status()
      if (answer[step]) return answer[step]!
      if (!answer.unsure.includes(step)) return null
    } catch (error) {
      // Asking again would never help here.
      if (error instanceof EngineError && error.replaced) throw new EngineError(GONE, { replaced: true })
    }
  }
  return undefined
}
