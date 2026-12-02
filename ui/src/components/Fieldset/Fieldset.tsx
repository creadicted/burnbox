import type { ReactNode } from 'react'
import './Fieldset.css'

export interface FieldsetProps {
  legend: ReactNode
  /** Number of columns the options are laid out in. */
  columns?: number
  children: ReactNode
}

/** Bordered group of related options, e.g. a set of radios. */
export function Fieldset({ legend, columns = 2, children }: FieldsetProps) {
  return (
    <fieldset className="bb-fieldset">
      <legend>{legend}</legend>
      <div style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}>{children}</div>
    </fieldset>
  )
}
