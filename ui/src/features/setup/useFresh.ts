import { useRef, useState } from 'react'

// Remembers which devices were listed before, so a refresh can highlight new ones.
export function useFresh() {
  const known = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [note, setNote] = useState('')
  const mark = (keys: string[]) => {
    const prev = known.current
    const added = prev ? keys.filter((k) => !prev.has(k)) : []
    setFresh(new Set(added))
    setNote(prev ? (added.length ? `${added.length} new found` : 'No new devices') : '')
    known.current = new Set(keys)
  }
  return { fresh, note, mark }
}
