import type { ReactNode } from 'react'
import { Card } from '../Card/Card'
import { cx } from '../cx'
import './SideMenu.css'

export interface SideMenuItem<T extends string> {
  id: T
  label: string
  /** Indent the entry under the one above it. */
  sub?: boolean
}

export interface SideMenuProps<T extends string> {
  items: readonly SideMenuItem<T>[]
  value: T
  onChange: (id: T) => void
  /** Extra content under the entries, e.g. a note. */
  children?: ReactNode
}

export function SideMenu<T extends string>({ items, value, onChange, children }: SideMenuProps<T>) {
  return (
    <Card as="nav" className="bb-sidemenu">
      {items.map((it) => (
        <button key={it.id} type="button" className={cx(it.id === value && 'on', it.sub && 'sub')} onClick={() => onChange(it.id)}>
          {it.label}
        </button>
      ))}
      {children}
    </Card>
  )
}
