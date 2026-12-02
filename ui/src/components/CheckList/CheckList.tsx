import type { HTMLAttributes } from 'react'
import { cx } from '../cx'
import './CheckList.css'

/** Container that lays out `Checkbox`es as tidy rows. */
export function CheckList({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('bb-checklist', className)} {...rest} />
}
