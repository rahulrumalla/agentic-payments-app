import { useEffect, useState } from 'react'

/** How long the reason takes to type, so the run can wait for it. */
export const CHAR_MS = 28
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

function Typed({ text, said }: { text: string; said?: boolean }) {
  const [shown, setShown] = useState(() => (said || still() ? text.length : 0))
  useEffect(() => {
    if (shown >= text.length) return
    // Counted from the clock, so a tab in the background does not fall behind.
    const from = Date.now() - shown * CHAR_MS
    const timer = setInterval(() => setShown(Math.min(text.length, Math.floor((Date.now() - from) / CHAR_MS))), CHAR_MS)
    return () => clearInterval(timer)
  }, [text])
  return (
    <>
      {/* Screen readers get the whole sentence at once. */}
      <span className="sr">{text}</span>
      {/* The part still to come holds its place, so the page does not jump while it types. */}
      <span aria-hidden="true">{text.slice(0, shown)}{shown < text.length && <i className="caret" />}<span className="unseen">{text.slice(shown)}</span></span>
    </>
  )
}

/** The agent's face. */
export const Robot = () => (
  <svg viewBox="0 0 40 40" aria-hidden="true">
    <path d="M20 11V6" /><circle className="spark" cx="20" cy="4.5" r="2.5" />
    <rect x="6" y="11" width="28" height="23" rx="8" />
    <circle className="eye" cx="15" cy="21" r="2.4" /><circle className="eye" cx="25" cy="21" r="2.4" />
    <path d="M16 28q4 2.5 8 0" />
  </svg>
)

/** The agent thinking out loud, in a small terminal. */
/** `said`: it has already been typed out once, so a second showing is complete. */
export function Thought({ who, text, said }: { who: string; text?: string; said?: boolean }) {
  return (
    <div className={`thought ${text ? 'speaking' : 'thinking'}`}>
      <Robot />
      <div>
        <strong>{who}</strong>
        <p>{text ? <Typed text={text} said={said} /> : <>Weighing them up<i className="caret" /></>}</p>
      </div>
    </div>
  )
}
