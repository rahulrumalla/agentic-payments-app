// Run once to turn on "Keep this wallet". Makes the agent's own signing key and saves it in .env.
import { appendFile, readFile } from 'node:fs/promises'
import { PrivyClient, generateP256KeyPair } from '@privy-io/node'

const { PRIVY_APP_ID: appId, PRIVY_APP_SECRET: appSecret } = process.env
if (!appId || !appSecret) throw new Error('Add PRIVY_APP_ID and PRIVY_APP_SECRET to .env first.')
if (/^AGENT_SIGNER_(ID|KEY)=./m.test(await readFile('.env', 'utf8').catch(() => ''))) throw new Error('.env already has an agent key. Replacing it would lock the agent out of kept wallets.')
const { publicKey, privateKey } = await generateP256KeyPair()
const signer = await new PrivyClient({ appId, appSecret }).keyQuorums().create({ public_keys: [publicKey], authorization_threshold: 1, display_name: 'Shopping agent' })
await appendFile('.env', `\n# Written by "npm run setup:keep". Keep the key secret.\nAGENT_SIGNER_ID=${signer.id}\nAGENT_SIGNER_KEY=${privateKey}\n`, { mode: 0o600 })
console.log('Saved in .env. Run "npm start" to use it.')
