import type { CSSProperties, HTMLAttributes } from 'react'
import { cx } from '../cx'
import './Stack.css'

export interface StackProps extends HTMLAttributes<HTMLDivElement> {
  /** Space between children in px. */
  gap?: number
}

/** Vertical layout with even spacing. */
export function Stack({ gap = 12, className, style, ...rest }: StackProps) {
  return <div className={cx('bb-stack', className)} style={{ ['--gap' as string]: `${gap}px`, ...style } as CSSProperties} {...rest} />
}
