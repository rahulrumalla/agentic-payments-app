// Loaded only when this app can keep wallets, because the sign-in library is large.
import { PrivyProvider, useLoginWithEmail, usePrivy } from '@privy-io/react-auth'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import type { Kept } from '../../shared/api.ts'
import { AGENT } from '../../shared/shop.ts'
import { messageOf, post } from './engines.ts'
import { Icon } from './icons.tsx'

type Props = { hasWallet: boolean; busy: boolean; kept: Kept | null; onKept: (kept: Kept) => void; onLeft: () => void; onProblem: () => void }

export default function Keep({ appId, ...props }: Props & { appId: string }) {
  return (
    <PrivyProvider appId={appId} config={{ loginMethods: ['email'], embeddedWallets: { ethereum: { createOnLogin: 'off' } }, externalWallets: { disableAllExternalWallets: true } }}>
      <Panel {...props} />
    </PrivyProvider>
  )
}

function Panel({ hasWallet, busy, kept, onKept, onLeft, onProblem }: Props) {
  const { ready, authenticated, user, getAccessToken, logout } = usePrivy()
  const { sendCode, loginWithCode } = useLoginWithEmail()
  const [step, setStep] = useState<'closed' | 'email' | 'code'>('closed')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const field = useId()
  const claiming = useRef(false)

  const attempt = async (work: () => Promise<unknown>, problem?: string) => {
    setWorking(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(problem ?? messageOf(e))
    } finally {
      setWorking(false)
    }
  }
  const claim = async () => {
    if (claiming.current) return
    claiming.current = true
    await attempt(async () => {
      onKept(await post<Kept>('keep', { token: await getAccessToken() }))
      setStep('closed')
      setCode('')
    })
    claiming.current = false
  }

  // Signed in, just now or on an earlier visit: bring back or take over the wallet.
  useEffect(() => {
    if (ready && authenticated && !kept && !busy && !working && !error) void claim()
  }, [ready, authenticated, kept, busy, working, error])

  // The panel may be closed when bringing the wallet back fails.
  useEffect(() => {
    if (error && authenticated) onProblem()
  }, [error, authenticated])

  const submitEmail = (event: FormEvent) => {
    event.preventDefault()
    void attempt(async () => { await sendCode({ email }); setStep('code') }, 'The code could not be sent. Check the address and try again.')
  }
  const submitCode = (event: FormEvent) => {
    event.preventDefault()
    void attempt(() => loginWithCode({ code }), 'That code did not work. Check it, or ask for a new one.')
  }
  const signOut = () => attempt(async () => {
    // The server forgets the visit first, so a failed sign-out never leaves the wallet open to the next person.
    await post('leave')
    await logout()
    onLeft()
  })

  if (!ready) return null
  const problem = error && <p role="alert" className="error"><Icon name="x" />{error}</p>

  if (kept) {
    const address = user?.email?.address
    return (
      <section className="keep account-row" aria-label="Your sign-in">
        <span className="initial" aria-hidden="true">{(address?.[0] ?? '?').toUpperCase()}</span>
        <b title={address}>{address ?? 'Your sign-in'}</b>
        <button className="icon-button" aria-label="Sign out" title="Sign out" disabled={working || busy} onClick={signOut}><Icon name="leave" /></button>
        {problem}
      </section>
    )
  }
  if (busy) return hasWallet ? <ul className="menu"><li><button disabled><span>Keep this wallet<small>Ready once {AGENT} has finished</small></span></button></li></ul> : null
  if (authenticated) return (
    <section className="keep" aria-label="Keep this wallet">
      <p role="status">{working ? 'Linking the wallet to you…' : 'You are signed in, but the wallet is not linked yet.'}</p>
      {problem}
      {!working && <div className="row"><button className="sec" onClick={claim}>Try again</button><button className="ghost" onClick={signOut}>Sign out</button></div>}
    </section>
  )
  if (step === 'closed') return (
    <ul className="menu">
      <li><button onClick={() => setStep('email')}>
        <span>{hasWallet ? 'Keep this wallet' : 'Sign in to a kept wallet'}<small>{hasWallet ? 'Use your email to find it again' : 'Use the email you kept it with'}</small></span><Icon name="chevron" />
      </button></li>
    </ul>
  )

  return (
    <section className="keep" aria-label="Keep this wallet">
      <strong>{hasWallet ? 'Keep this wallet' : 'Find your wallet'}</strong>
      {step === 'email' ? (
        <form onSubmit={submitEmail}>
          <label htmlFor={field}>Your email</label>
          <div className="row"><input id={field} type="email" required autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /><button className="pri" disabled={working}>{working ? 'Sending…' : 'Send me a code'}</button></div>
        </form>
      ) : (
        <form onSubmit={submitCode}>
          <label htmlFor={field}>The 6-digit code sent to {email}</label>
          <div className="row"><input id={field} key="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value)} /><button className="pri" disabled={working}>{working ? 'Checking…' : 'Confirm'}</button></div>
        </form>
      )}
      {problem}
      <div className="row">
        {step === 'code' && <button className="ghost" onClick={() => { setStep('email'); setError('') }}>Use another email or get a new code</button>}
        <button className="ghost" onClick={() => { setStep('closed'); setError('') }}>Not now</button>
      </div>
      <p className="small muted">Privy handles the sign-in and stores your email for it.</p>
    </section>
  )
}
