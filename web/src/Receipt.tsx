import { AGENT, FEE, money } from '../../shared/shop.ts'
import { Icon } from './icons.tsx'
import { isOver, paymentsOf, type useAgent } from './useAgent.ts'

const cash = (cents: number) => `$${(cents / 100).toFixed(2)}`

/** Fills in as money moves. */
export function Receipt({ run, budget }: { run: ReturnType<typeof useAgent>['run']; budget: number }) {
  const over = isOver(run.stage)
  const paid = paymentsOf(run)
  const yours = budget - paid.reduce((sum, p) => sum + p.cents, 0)
  // A payment with no answer yet: neither paid nor not paid.
  const unsure = run.stage === 'unsure' || ((run.stage === 'checking' || run.stage === 'replaced') && run.checking !== null)
  // The fee is held until a present has been bought, and stays owed if paying it fails.
  const held = !run.fee && (!over || unsure || (run.order !== null && !run.ended))
  return (
    <section id="receipt" className="receipt" aria-label="Receipt">
      <div className="spend">
        <div><span>Spent</span><span><b key={budget - yours}>{cash(budget - yours)}</b> of {money(budget)}</span></div>
        <span className="bar" aria-hidden="true"><i style={{ transform: `scaleX(${Math.min(1, (budget - yours) / budget)})` }} /></span>
      </div>
      <div className="lines">
        {paid.map((p, i) => (
          <div className="line" key={i}>
            <span>{p.who}</span>
            <span className="paid">{cash(p.cents)}
              {p.txUrl ? <a className="see" href={p.txUrl} target="_blank" rel="noreferrer" aria-label={`See payment: ${p.who}`} title="See payment"><Icon name="external" /></a> : <span className="see" />}
            </span>
          </div>
        ))}
        {unsure && run.checking !== 'fee' && <div className="line pending"><span>{run.checking === 'order' ? 'Shop payment' : 'Review payment'}, being checked</span><span className="paid">?<span className="see" /></span></div>}
        {held && <div className="line pending"><span>{run.order ? (unsure ? `${AGENT}'s fee, being checked` : `${AGENT}'s fee, not paid yet`) : `${AGENT}'s fee, held until she buys`}</span><span className="paid">{money(FEE)}<span className="see" /></span></div>}
        {over && !unsure && run.stage !== 'busy' && !run.order && <div className="line pending"><span>{AGENT}'s fee, nothing bought</span><span className="paid">$0.00<span className="see" /></span></div>}
      </div>
      <div className="line total"><span>{unsure ? 'Left, if it did not go through' : over ? 'Not spent, still yours' : 'Left to spend on the job'}</span><span key={yours} className="figure">{cash(over || !held ? yours : yours - FEE)}</span></div>
    </section>
  )
}
