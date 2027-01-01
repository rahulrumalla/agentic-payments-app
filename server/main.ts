import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { judgeFromEnv } from './judge.ts'
import { createLedger } from './ledger.ts'
import { walletsFromEnv } from './wallets.ts'

const production = process.env.NODE_ENV === 'production'
const ledger = createLedger(process.env.AGENT_FILE ?? 'data/agent.json')
const wallets = walletsFromEnv(process.env, ledger)
if (production && !process.env.MPP_SECRET_KEY) throw new Error('Missing settings: MPP_SECRET_KEY (openssl rand -hex 32).')
const judge = judgeFromEnv(process.env)
const app = createApp({ wallets, ledger, judge, production, secretKey: process.env.MPP_SECRET_KEY, clientIpHeader: process.env.CLIENT_IP_HEADER })
const port = Number(process.env.PORT ?? 8787)
const server = serve({ fetch: app.fetch, port, hostname: production ? '0.0.0.0' : '127.0.0.1' }, () => console.log(`Listening on port ${port}, wallets: ${wallets.kind}, presents picked by: ${judge?.model ?? 'review scores (add ANTHROPIC_API_KEY to .env for Claude)'}`))
process.on('SIGTERM', () => server.close(() => process.exit(0)))
