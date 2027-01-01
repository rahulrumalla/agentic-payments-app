import { execFileSync } from 'node:child_process'
import { parseEnv } from 'node:util'

const KEYS = ['ANTHROPIC_API_KEY', 'MPP_SECRET_KEY', 'PRIVY_APP_ID', 'PRIVY_APP_SECRET', 'AGENT_SIGNER_KEY']

/** The settings in a .env file that are Proton Pass references. What is already set wins, as it does when Node reads .env. */
export const references = (file: string, env: NodeJS.ProcessEnv = process.env) =>
  Object.fromEntries(Object.entries(parseEnv(file)).filter(([name, value]) => env[name] === undefined && value?.includes('pass://')))

/** Stops if a key is still a reference, because its text would then be used as the key. */
export const checkKeys = (env: NodeJS.ProcessEnv = process.env) => {
  const names = KEYS.filter((name) => env[name]?.includes('pass://'))
  if (names.length) throw new Error(`Still a Proton Pass reference, not a key: ${names.join(', ')}. Start the app with "npm start" or "npm run dev".`)
}

/** Saves a key in the vault that another reference points to, and returns the reference to it. */
export const saveKey = (besides: string, title: string, key: string, run: typeof execFileSync = execFileSync) => {
  const vault = besides.match(/^pass:\/\/([^/]+)\//)?.[1]
  if (!vault) throw new Error('That is not a Proton Pass reference.')
  // A reference names its vault by name or by ID, which is a long string without spaces.
  const flag = /^[\w-]{40,}={0,2}$/.test(vault) ? '--share-id' : '--vault-name'
  const item = { title, note: '', sections: [{ section_name: 'Key', fields: [{ field_name: 'key', field_type: 'hidden', value: key }] }], extra_fields: [] }
  // Sent as input, because other programs can see a command's arguments.
  run('pass-cli', ['item', 'create', 'custom', flag, vault, '--from-template', '-'], { input: JSON.stringify(item), stdio: ['pipe', 'ignore', 'inherit'] })
  return `pass://${vault}/${title}/key`
}
