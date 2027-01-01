import { JOB_MAX, TEMPLATES } from '../../shared/shop.ts'
import { Icon } from './icons.tsx'

const ICONS = { birthday: 'cake', anniversary: 'heart', christmas: 'tree' } as const

/** What the visitor wants: a ready-made request, or their own words. */
export function Intent({ job, change }: { job: string; change: (job: string) => void }) {
  const template = TEMPLATES.find((t) => t.job === job)
  return (
    <>
      <h2 id="want">What should Eve find?</h2>
      <div className="chips" role="group" aria-label="Start from">
        {TEMPLATES.map((t) => <button key={t.id} className="chip" aria-pressed={t === template} onClick={() => change(t.job)}><Icon name={ICONS[t.id]} />{t.label}</button>)}
        <button className="chip" aria-pressed={!template} onClick={() => { change(''); document.getElementById('job')?.focus() }}><Icon name="pencil" />My own</button>
      </div>
      <textarea id="job" aria-labelledby="want" aria-describedby="job-note" rows={3} maxLength={JOB_MAX} value={job} onChange={(e) => change(e.target.value)} placeholder="Find a present for my sister. She loves painting and her dog." />
      <div className="foot" id="job-note"><span>Claude reads this, so leave out personal details.</span><span className="count-chars">{job.length} / {JOB_MAX}</span></div>
    </>
  )
}
