import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Address } from 'viem'
import type { Job } from '../shared/api.ts'

/** Enough for the wallet menu. Older wallets drop off, and the block explorer keeps everything. */
const PER_WALLET = 10
const WALLETS = 1000

type Saved = { jobs: Record<string, number>; localAgent?: Address; history?: Record<string, Job[]>; judged?: { day: string; calls: number } }

/** Remembers how many jobs the agent was paid for. Its balance is not here, because that is read from the network. */
export function createLedger(file?: string) {
  let saved: Saved = { jobs: {} }
  if (file) {
    try {
      saved = JSON.parse(readFileSync(file, 'utf8')) as Saved
    } catch (error) {
      // A damaged file stops the app here, rather than being replaced by a count of zero.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error(`${file} cannot be read: ${(error as Error).message}`)
    }
  }
  const save = () => {
    if (!file) return
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(`${file}.new`, JSON.stringify(saved, null, 2) + '\n')
    renameSync(`${file}.new`, file)
  }
  return {
    jobs: (agent: Address) => saved.jobs[agent] ?? 0,
    addJob: (agent: Address) => {
      saved.jobs[agent] = (saved.jobs[agent] ?? 0) + 1
      // The fee is already paid by now, so a full disk must not turn the job away.
      try { save() } catch (error) { console.error('The job count was not saved.', error) }
    },
    /** Counts one call to Claude against today's total (UTC). False once the total is used up. */
    spendJudging: (limit: number, now = new Date()) => {
      const day = now.toISOString().slice(0, 10)
      const calls = saved.judged?.day === day ? saved.judged.calls : 0
      if (calls >= limit) return false
      saved.judged = { day, calls: calls + 1 }
      try { save() } catch (error) { console.error('The count of calls to Claude was not saved.', error) }
      return true
    },
    history: (wallet: Address) => saved.history?.[wallet] ?? [],
    /** Adds a job to a wallet's list, or brings it up to date. Newest first. */
    remember: (wallet: Address, job: Job) => {
      const all = (saved.history ??= {})
      const list = [job, ...(all[wallet] ?? []).filter((j) => j.id !== job.id)].sort((a, b) => b.at - a.at).slice(0, PER_WALLET)
      delete all[wallet]
      all[wallet] = list
      for (const old of Object.keys(all).slice(0, -WALLETS)) delete all[old]
      // The payment has happened by now, so a full disk must not turn it into an error.
      try { save() } catch (error) { console.error('The job list was not saved.', error) }
    },
    /** Without Privy, the agent still needs the same wallet after a restart. */
    localAgent: (make: () => Address) => {
      if (!saved.localAgent) { saved.localAgent = make(); save() }
      return saved.localAgent
    },
  }
}
export type Ledger = ReturnType<typeof createLedger>
