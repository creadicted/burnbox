import { useEffect, useState } from 'react'

export type Scheme = 'night' | 'day'
const KEY = 'bb-scheme'

const initial = (): Scheme => (localStorage.getItem(KEY) === 'day' ? 'day' : 'night')

/** Night (default) or Workshop (day) colour scheme, kept in localStorage and set on <html>. */
export function useScheme(): [Scheme, () => void] {
  const [scheme, setScheme] = useState<Scheme>(initial)
  useEffect(() => {
    if (scheme === 'day') document.documentElement.dataset.scheme = 'day'
    else delete document.documentElement.dataset.scheme
    try { localStorage.setItem(KEY, scheme) } catch { /* private mode */ }
  }, [scheme])
  return [scheme, () => setScheme((s) => (s === 'day' ? 'night' : 'day'))]
}
