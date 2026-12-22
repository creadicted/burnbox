import { useCallback, useEffect, useState } from 'react'
import { api, type Drawing } from '../../lib/api'
import { Button, IconDeviceFloppy, IconDownload, IconFolderOpen, IconPencil, IconTrash, IconUpload, Input, Sheet } from '../../components'
import './drawings.css'

type Props = {
  /** The SVG the job on the bed was made from, when there is one. */
  current: { name: string; text: string; id?: string } | null
  onClose: () => void
  /** Opens a stored drawing on the workspace. */
  onOpen: (name: string, svg: string, id: string) => void
  /** The current drawing was stored (created, or written over its earlier copy). */
  onSaved: (d: Drawing) => void
  onNotify: (msg: string, error?: boolean) => void
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1 << 20 ? `${(n / 1024).toFixed(0)} KB` : `${(n / (1 << 20)).toFixed(1)} MB`)

/** The drawings stored on the Pi: open them on the bed, save the current one, rename, export and delete. */
export function DrawingsSheet({ current, onClose, onOpen, onSaved, onNotify }: Props) {
  const [list, setList] = useState<Drawing[] | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(() => api.drawings().then(setList).catch((e) => onNotify((e as Error).message, true)), [onNotify])
  useEffect(() => { refresh() }, [refresh])

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    try { await f(); await refresh() } catch (e) { onNotify((e as Error).message, true) } finally { setBusy(false) }
  }
  const upload = (file: File) => run(async () => {
    const d = await api.saveDrawing(file.name, await file.text())
    onNotify(`${d.name} added`)
  })
  const open = (d: Drawing) => run(async () => onOpen(d.name, await api.drawingSvg(d.id), d.id))

  return (
    <Sheet title="Drawings" onClose={onClose} actions={
      <>
        <Button size="sm" disabled={!current || busy} title={current ? undefined : 'Open or draw something on the bed first'}
          onClick={() => current && run(async () => {
            // Written over its earlier copy, unless that was deleted meanwhile.
            const d = await (current.id ? api.updateDrawing(current.id, current.text).catch(() => api.saveDrawing(current.name, current.text)) : api.saveDrawing(current.name, current.text))
            onSaved(d); onNotify(`Saved as ${d.name}`)
          })}>
          <IconDeviceFloppy size={16} />Save current
        </Button>
        <label className="bb-btn bb-btn--sm drawings-upload">
          <IconUpload size={16} />Upload SVG
          <input type="file" hidden accept=".svg,image/svg+xml" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = '' }} />
        </label>
      </>
    }>
      <div className="drawings">
        {list === null ? <p className="muted">Loading…</p> : list.length === 0 ? (
          <p className="muted">No drawings yet. Open an SVG on the bed and choose Save current, or upload one. Drawings stay on the Pi.</p>
        ) : (
          <ul className="drawings-list">
            {list.map((d) => (
              <li key={d.id}>
                <button type="button" className="drawings-thumb" aria-label={`Open ${d.name}`} disabled={busy} onClick={() => open(d)}>
                  <img src={api.drawingUrl(d.id)} alt="" loading="lazy" />
                </button>
                <div className="drawings-info">
                  {renaming?.id === d.id ? (
                    <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api.renameDrawing(d.id, renaming.name); setRenaming(null) }) }}>
                      <Input autoFocus aria-label="Drawing name" value={renaming.name} onChange={(e) => setRenaming({ id: d.id, name: e.target.value })}
                        onBlur={() => setRenaming(null)} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null) } }} />
                    </form>
                  ) : <div className="drawings-name ellipsis" title={d.name}>{d.name}</div>}
                  <div className="muted small">{when(d.modified)} · {kb(d.size)}</div>
                </div>
                <div className="drawings-actions">
                  {confirmDel === d.id ? (
                    <>
                      <Button size="sm" variant="danger" disabled={busy} onClick={() => run(async () => { await api.deleteDrawing(d.id); setConfirmDel(null) })}>Delete {d.name}?</Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDel(null)}>Keep</Button>
                    </>
                  ) : (
                    <>
                      <Button size="sm" variant="primary" disabled={busy} onClick={() => open(d)}><IconFolderOpen size={16} />Open</Button>
                      <Button size="sm" variant="ghost" aria-label={`Rename ${d.name}`} title="Rename" onClick={() => setRenaming({ id: d.id, name: d.name })}><IconPencil size={16} /></Button>
                      <a className="bb-btn bb-btn--sm bb-btn--ghost" aria-label={`Export ${d.name}`} title="Export SVG" href={api.drawingUrl(d.id, true)} download><IconDownload size={16} /></a>
                      <Button size="sm" variant="ghost" aria-label={`Delete ${d.name}`} title="Delete" onClick={() => setConfirmDel(d.id)}><IconTrash size={16} /></Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  )
}
