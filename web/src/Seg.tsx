import { useId, useLayoutEffect, useRef } from 'react'

type Props<T> = { options: { value: T; label: string }[]; value: T; pick: (value: T) => void; 'aria-label'?: string; 'aria-labelledby'?: string }

/** The design system's segmented control, with one highlight that slides to the picked choice and takes its size. */
export function Seg<T extends string | number>({ options, value, pick, ...name }: Props<T>) {
  const group = useId()
  const root = useRef<HTMLFieldSetElement>(null)
  const slide = useRef<HTMLElement>(null)
  const place = () => {
    const on = root.current?.querySelector<HTMLElement>('label:has(:checked)')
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
    for (const part of [root.current!, ...root.current!.querySelectorAll('label')]) watch.observe(part)
    return () => watch.disconnect()
  }, [])
  return (
    <fieldset className="seg" ref={root} {...name}>
      <i className="slide" ref={slide} aria-hidden="true" />
      {options.map((o) => <label key={o.value}><input type="radio" name={group} checked={o.value === value} onChange={() => pick(o.value)} /><span>{o.label}</span></label>)}
    </fieldset>
  )
}
