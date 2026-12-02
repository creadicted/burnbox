import type { CSSProperties, HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Columns.css'

export interface ColumnsProps extends HTMLAttributes<HTMLDivElement> {
  /** Space between columns in px. */
  gap?: number
  align?: 'start' | 'end'
}

/** Two equal columns that collapse to one on narrow screens. */
export function Columns({ gap = 16, align = 'end', className, style, ...rest }: ColumnsProps) {
  return <div className={cx('bb-columns', className)} style={{ ['--gap' as string]: `${gap}px`, alignItems: align, ...style } as CSSProperties} {...rest} />
}
