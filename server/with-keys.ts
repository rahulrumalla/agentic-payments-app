// Runs a command. If .env has Proton Pass references, that command alone gets the real keys.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { references } from './secrets.ts'

const command = process.argv.slice(2)
const found = existsSync('.env') ? references(readFileSync('.env', 'utf8')) : {}
const [program, ...args] = Object.keys(found).length ? ['pass-cli', 'run', '--', ...command] : command
const child = spawn(program!, args, { stdio: 'inherit', env: { ...process.env, ...found } })
child.on('error', (error: NodeJS.ErrnoException) => {
  console.error(program === 'pass-cli' && error.code === 'ENOENT' ? '.env has Proton Pass references, but pass-cli is not installed.' : error.message)
  process.exit(1)
})
// Ctrl+C reaches the command too, so wait for it to finish.
process.on('SIGINT', () => {})
process.on('SIGTERM', () => child.kill('SIGTERM'))
child.on('exit', (code) => process.exit(code ?? 1))
