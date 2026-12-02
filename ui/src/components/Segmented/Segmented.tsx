import type { ReactNode } from 'react'
import { cx } from '../cx'
import './Segmented.css'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: ReactNode
  /** Hover text, also the accessible name for an icon-only option. */
  title?: string
}

export interface SegmentedProps<T extends string | number> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  /** Numbers in mono (distances, speeds). */
  mono?: boolean
  'aria-label'?: string
}

/** Small button group where exactly one option is selected. */
export function Segmented<T extends string | number>({ options, value, onChange, mono, ...rest }: SegmentedProps<T>) {
  return (
    <div className={cx('bb-seg', mono && 'bb-seg--mono')} role="group" {...rest}>
      {options.map((o) => (
        <button key={o.value} type="button" className={cx(o.value === value && 'on')} aria-pressed={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
