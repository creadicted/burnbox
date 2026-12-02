import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './PickList.css'

export function PickList({ className, ...rest }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cx('bb-pick', className)} {...rest} />
}

export interface PickItemProps extends HTMLAttributes<HTMLLIElement> {
  /** The currently chosen entry. */
  selected?: boolean
  /** Briefly glows, for entries that just appeared. */
  fresh?: boolean
  children: ReactNode
}

export function PickItem({ selected, fresh, className, ...rest }: PickItemProps) {
  return <li className={cx(selected && 'sel', fresh && 'fresh', className)} {...rest} />
}
