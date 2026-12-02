import { cx } from '../cx'
import './Segmented.css'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: string
}

export interface SegmentedProps<T extends string | number> {
  options: readonly SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  'aria-label'?: string
}

/** Small button group where exactly one option is selected. */
export function Segmented<T extends string | number>({ options, value, onChange, ...rest }: SegmentedProps<T>) {
  return (
    <div className="bb-seg" role="group" {...rest}>
      {options.map((o) => (
        <button key={o.value} type="button" className={cx(o.value === value && 'on')} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
