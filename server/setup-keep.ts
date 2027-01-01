// Run once to turn on "Keep this wallet". Makes the agent's own signing key and saves it in .env,
// or in Proton Pass if that is where PRIVY_APP_SECRET is, with only a reference in .env.
import { appendFile, readFile } from 'node:fs/promises'
import { PrivyClient, generateP256KeyPair } from '@privy-io/node'
import { checkKeys, references, saveKey } from './secrets.ts'

checkKeys()
const { PRIVY_APP_ID: appId, PRIVY_APP_SECRET: appSecret } = process.env
if (!appId || !appSecret) throw new Error('Add PRIVY_APP_ID and PRIVY_APP_SECRET to .env first.')
const file = await readFile('.env', 'utf8').catch(() => '')
if (/^AGENT_SIGNER_(ID|KEY)=./m.test(file)) throw new Error('.env already has an agent key. Replacing it would lock the agent out of kept wallets.')
const { publicKey, privateKey } = await generateP256KeyPair()
const signer = await new PrivyClient({ appId, appSecret }).keyQuorums().create({ public_keys: [publicKey], authorization_threshold: 1, display_name: 'Shopping agent' })
// An empty environment, because the real secret is already set here. The ID keeps the title unique.
const besides = references(file, {}).PRIVY_APP_SECRET
const key = besides ? saveKey(besides, `Shopping agent key ${signer.id}`, privateKey) : privateKey
await appendFile('.env', `\n# Written by "npm run setup:keep". ${besides ? 'The key is in Proton Pass.' : 'Keep the key secret.'}\nAGENT_SIGNER_ID=${signer.id}\nAGENT_SIGNER_KEY="${key}"\n`, { mode: 0o600 })
console.log('Saved. Run "npm start" to use it.')
