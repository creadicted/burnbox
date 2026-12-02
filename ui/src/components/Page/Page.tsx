import type { HTMLAttributes, ReactNode } from 'react'
import { cx } from '../cx'
import './Page.css'

/** Centred, width-limited page body. */
export function Page({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cx('bb-page', className)} {...rest} />
}

/** Page title with room for actions on the right. */
export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <header className="bb-page__head">
      <h1>{title}</h1>
      <span className="grow" />
      {children}
    </header>
  )
}

/** Row for the buttons at the bottom of a page. */
export function PageFooter({ children }: { children: ReactNode }) {
  return <footer className="bb-page__foot">{children}</footer>
}
