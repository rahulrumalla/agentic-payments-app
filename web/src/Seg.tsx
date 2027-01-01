import { useLayoutEffect, useRef } from 'react'

type Props<T> = { options: { value: T; label: string }[]; value: T; pick: (value: T) => void; 'aria-label'?: string; 'aria-labelledby'?: string }

/** A row of choices, with one highlight that slides to the picked one and takes its size. */
export function Seg<T extends string | number>({ options, value, pick, ...name }: Props<T>) {
  const root = useRef<HTMLDivElement>(null)
  const slide = useRef<HTMLElement>(null)
  const place = () => {
    const on = root.current?.querySelector<HTMLElement>('[aria-pressed=true]')
    const mark = slide.current
    if (!mark) return
    // Out of sight, as in the closed wallet menu, there is nothing to measure. It is placed afresh when seen.
    if (!on?.offsetWidth) return void delete mark.dataset.ready
    Object.assign(mark.style, { width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px`, transform: `translate(${on.offsetLeft}px,${on.offsetTop}px)` })
    if (mark.dataset.ready === undefined) {
      // The first placing is in place before movement is switched on.
      void mark.offsetWidth
      mark.dataset.ready = ''
    }
  }
  useLayoutEffect(place)
  useLayoutEffect(() => {
    const watch = new ResizeObserver(place)
    for (const part of [root.current!, ...root.current!.querySelectorAll('button')]) watch.observe(part)
    return () => watch.disconnect()
  }, [])
  return (
    <div className="seg" role="group" ref={root} {...name}>
      <i className="slide" ref={slide} aria-hidden="true" />
      {options.map((o) => <button key={o.value} aria-pressed={o.value === value} onClick={() => pick(o.value)}>{o.label}</button>)}
    </div>
  )
}
