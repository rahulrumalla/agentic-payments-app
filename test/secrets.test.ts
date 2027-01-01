import assert from 'node:assert/strict'
import test from 'node:test'
import { checkKeys, references, saveKey } from '../server/secrets.ts'

test('only references that are not already set are fetched from Proton Pass', () => {
  const file = 'A="pass://Vault/Item/a"\nB=pass://Vault/Item/b\nPORT=1234\n'
  assert.deepEqual(references(file, { B: 'already set' }), { A: 'pass://Vault/Item/a' })
})

test('a key that is still a reference stops the app, and only its name is shown', () => {
  checkKeys({ ANTHROPIC_API_KEY: 'a real key', MPP_SECRET_KEY: '' })
  assert.throws(() => checkKeys({ MPP_SECRET_KEY: 'pass://Team/Item/key' }), (error: Error) =>
    error.message.includes('MPP_SECRET_KEY') && !error.message.includes('Team'))
})

test('a new key goes to the same vault as input, never as an argument', () => {
  const calls: [string, string[], { input: string }][] = []
  const run = ((...call: (typeof calls)[number]) => { calls.push(call) }) as never
  assert.equal(saveKey('pass://My vault/Privy/secret', 'Agent key', 'private-key', run), 'pass://My vault/Agent key/key')
  saveKey(`pass://${'a'.repeat(60)}==/Privy/secret`, 'Agent key', 'private-key', run)
  assert.deepEqual(calls.map(([, args]) => args[3]), ['--vault-name', '--share-id'])
  assert.ok(!calls[0]![1].join(' ').includes('private-key'))
  assert.equal(JSON.parse(calls[0]![2].input).sections[0].fields[0].value, 'private-key')
})
