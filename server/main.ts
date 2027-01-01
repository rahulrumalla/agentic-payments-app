import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { judgeFromEnv } from './judge.ts'
import { createLedger } from './ledger.ts'
import { checkKeys } from './secrets.ts'
import { walletsFromEnv } from './wallets.ts'

checkKeys()
const production = process.env.NODE_ENV === 'production'
const ledger = createLedger(process.env.AGENT_FILE ?? 'data/agent.json')
const wallets = walletsFromEnv(process.env, ledger)
if (production && !process.env.MPP_SECRET_KEY) throw new Error('Missing settings: MPP_SECRET_KEY (openssl rand -hex 32).')
const judge = judgeFromEnv(process.env)
// The most calls to Claude in a day. Each job makes two.
const judgingsPerDay = process.env.JUDGINGS_PER_DAY ? Number(process.env.JUDGINGS_PER_DAY) : undefined
if (judgingsPerDay !== undefined && !(Number.isInteger(judgingsPerDay) && judgingsPerDay >= 0)) throw new Error('JUDGINGS_PER_DAY must be a whole number.')
const app = createApp({ wallets, ledger, judge, judgingsPerDay, production, secretKey: process.env.MPP_SECRET_KEY, clientIpHeader: process.env.CLIENT_IP_HEADER })
const port = Number(process.env.PORT ?? 8787)
const server = serve({ fetch: app.fetch, port, hostname: production ? '0.0.0.0' : '127.0.0.1' }, () => console.log(`Listening on port ${port}, wallets: ${wallets.kind}, presents picked by: ${judge?.model ?? 'review scores (add ANTHROPIC_API_KEY to .env for Claude)'}`))
process.on('SIGTERM', () => server.close(() => process.exit(0)))
