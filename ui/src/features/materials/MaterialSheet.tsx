import { useMemo, useState } from 'react'
import { api, type ConfigResponse, type Op, type Preset } from '../../lib/api'
import { prefsOf, speedFromUnit, speedInput, speedToUnit } from '../../lib/prefs'
import { Button, cx, IconCheck, IconCopy, IconPlus, IconSearch, IconTrash, Input, NumField, Sheet, Switch } from '../../components'
import { Swatch } from '../workspace/MaterialPicker'
import '../guide/guide.css'
import './materials.css'

type Props = {
  cfg: ConfigResponse; running: boolean; initial?: string
  onClose: () => void; onSaved: (c: ConfigResponse) => void
  onNotify: (msg: string, error?: boolean) => void
}

const GROUPS = ['Wood', 'Plastic', 'Paper and leather', 'Stone and metal', 'Custom']
const ROWS: { k: 'cut' | 'score' | 'engrave'; label: string }[] = [
  { k: 'cut', label: 'Cut' }, { k: 'score', label: 'Engrave lines' }, { k: 'engrave', label: 'Engrave image' },
]

/** Materials: the list on the left, the selected material's settings on the right. */
export function MaterialSheet({ cfg, running, initial, onClose, onSaved, onNotify }: Props) {
  const presets = cfg.config.presets
  const active = cfg.config.activePreset
  const [sel, setSel] = useState(initial ?? active)
  const [drafts, setDrafts] = useState<Record<string, Preset>>({})
  const [q, setQ] = useState('')
  const [naming, setNaming] = useState(false)
  const [newName, setNewName] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const unit = prefsOf(cfg.config).speedUnit
  const lim = speedInput(unit)

  const saved = presets.find((x) => x.name === sel) ?? presets[0]
  const p = drafts[saved.name] ?? saved
  const dirty = (n: string) => !!drafts[n] && JSON.stringify(drafts[n]) !== JSON.stringify(presets.find((x) => x.name === n))
  const edit = (next: Preset) => setDrafts({ ...drafts, [saved.name]: next })
  const set = (k: 'cut' | 'score' | 'engrave', o: Op) => edit({ ...p, [k]: o })
  const list = useMemo(() => presets.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())), [presets, q])

  const run = async (f: () => Promise<void>) => {
    setSaving(true); setError('')
    try { await f() } catch (e) { setError((e as Error).message) } finally { setSaving(false) }
  }
  const refresh = async () => onSaved(await api.config())
  const clearDraft = (n: string) => setDrafts((d) => { const c = { ...d }; delete c[n]; return c })

  const save = () => run(async () => {
    const name = p.name.trim()
    await api.savePreset({ ...p, name })
    if (name !== saved.name) { // renamed: the new entry replaces the old one
      if (saved.name === active) await api.setActivePreset(name)
      await api.deletePreset(saved.name)
      clearDraft(saved.name); setSel(name)
    } else clearDraft(name)
    await refresh()
    onNotify(`${name} saved`)
  })
  const use = () => run(async () => { onSaved(await api.setActivePreset(saved.name)); onNotify(`${saved.name} loaded`) })
  const create = () => run(async () => {
    const n = newName.trim()
    if (!n) return
    await api.savePreset({ ...p, name: n, category: 'Custom', starting: false, note: '' })
    await refresh(); setSel(n); setNaming(false); setNewName('')
  })
  const duplicate = () => run(async () => {
    const names = new Set(presets.map((x) => x.name))
    let n = `${saved.name} copy`
    for (let i = 2; names.has(n); i++) n = `${saved.name} copy ${i}`
    await api.savePreset({ ...p, name: n, starting: false })
    await refresh(); setSel(n); onNotify(`${n} created`)
  })
  const remove = () => run(async () => {
    await api.deletePreset(saved.name)
    clearDraft(saved.name); setConfirmDel(false); setSel(active)
    await refresh(); onNotify(`${saved.name} deleted`)
  })

  const op = (o: Op) => (o.off ? 'none' : `${o.power} · ${speedToUnit(o.speed, unit)}`)
  const isActive = saved.name === active
  return (
    <Sheet wide title="Materials" onClose={onClose}>
      <div className="gb">
        <div className="gnav mnav">
          <label className="msearch"><IconSearch size={16} /><input placeholder="Search materials" value={q} onChange={(e) => setQ(e.target.value)} /></label>
          {GROUPS.map((g) => {
            const rows = list.filter((x) => (x.category || 'Custom') === g)
            if (!rows.length) return null
            return (
              <div key={g} style={{ display: 'contents' }}>
                <small>{g}</small>
                {rows.map((x) => (
                  <button key={x.name} className={cx('mitem', x.name === sel && 'on')} onClick={() => { setSel(x.name); setConfirmDel(false) }}>
                    <Swatch p={x} size={26} />
                    <span className="grow ellipsis">{x.name}</span>
                    {dirty(x.name) && <i className="dirty" title="Unsaved changes" />}
                    {x.name === active && <IconCheck size={16} className="tick" aria-label="Active" />}
                    <em>{op(x.cut)}</em>
                  </button>
                ))}
              </div>
            )
          })}
          {naming ? (
            <form className="newrow" onSubmit={(e) => { e.preventDefault(); create() }}>
              <Input autoFocus maxLength={60} placeholder={`Name (copies ${saved.name})`} value={newName} onChange={(e) => setNewName(e.target.value)} />
              <Button size="sm" variant="primary" type="submit" disabled={!newName.trim() || saving}>Create</Button>
              <Button size="sm" variant="ghost" onClick={() => setNaming(false)}>Cancel</Button>
            </form>
          ) : (
            <Button size="sm" icon={<IconPlus size={14} />} disabled={running} onClick={() => setNaming(true)}>New material</Button>
          )}
        </div>

        <div className="gd matsheet">
          <div className="mat-name">
            <Swatch p={p} size={40} />
            <div className="grow" style={{ minWidth: 0 }}>
              <Input aria-label="Material name" value={p.name} maxLength={60} onChange={(e) => edit({ ...p, name: e.target.value })} />
              <div className="muted small" style={{ marginTop: 4 }}>
                {p.starting ? 'Typical starting values for a 20 W diode. A 10 W laser needs lower speeds. Run a test grid and save what works.' : 'Your values.'}
              </div>
            </div>
          </div>
          <table className="mat">
            <thead><tr><th /><th>Power %</th><th>Speed {unit}</th><th>Passes</th></tr></thead>
            <tbody>
              {ROWS.map(({ k, label }) => {
                const o = p[k]
                return (
                  <tr key={k} className={cx(o.off && 'off')}>
                    <td><label className="usebox"><input type="checkbox" checked={!o.off} aria-label={`Use ${label}`} onChange={(e) => set(k, { ...o, off: !e.target.checked })} />{label}</label></td>
                    <td><NumField aria-label={`${label} power`} min={0} max={100} disabled={o.off} value={o.power} onChange={(e) => set(k, { ...o, power: e.target.valueAsNumber || 0 })} /></td>
                    <td><NumField aria-label={`${label} speed`} {...lim} disabled={o.off} value={speedToUnit(o.speed, unit)} onChange={(e) => set(k, { ...o, speed: speedFromUnit(e.target.valueAsNumber || 0, unit) })} /></td>
                    <td><NumField aria-label={`${label} passes`} min={1} max={20} step={1} disabled={o.off} value={o.passes} onChange={(e) => set(k, { ...o, passes: Math.round(e.target.valueAsNumber) || 1 })} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          <div className="toggle"><Switch label="Air assist on during jobs" checked={p.airAssist} onChange={(e) => edit({ ...p, airAssist: e.target.checked })} /></div>
          <div className="toggle"><span>Line interval</span>
            <NumField aria-label="Line interval" unit="mm" min={0.03} max={1} step={0.01} value={p.lineInterval} className="narrow" onChange={(e) => edit({ ...p, lineInterval: e.target.valueAsNumber || 0.1 })} /></div>
          <div className="toggle"><span>Overscan</span>
            <NumField aria-label="Overscan" unit="mm" min={0} max={20} step={0.5} value={p.overscan} className="narrow" onChange={(e) => edit({ ...p, overscan: e.target.valueAsNumber || 0 })} /></div>
          <label className="fl">Note<Input value={p.note ?? ''} maxLength={200} placeholder="e.g. mask with tape" onChange={(e) => edit({ ...p, note: e.target.value })} /></label>

          <div className="sheet-foot inpane">
            {error && <span className="error small">{error}</span>}
            {running && <span className="muted small">Stop the job before saving.</span>}
            {!isActive && (confirmDel
              ? <><span className="small">Delete {saved.name}?</span><Button size="sm" variant="danger" disabled={saving} onClick={remove}>Delete</Button><Button size="sm" variant="ghost" onClick={() => setConfirmDel(false)}>Keep</Button></>
              : <Button size="sm" variant="ghost" icon={<IconTrash size={14} />} disabled={running} onClick={() => setConfirmDel(true)}>Delete</Button>)}
            <Button size="sm" variant="ghost" icon={<IconCopy size={14} />} disabled={running || saving} onClick={duplicate}>Duplicate</Button>
            <span className="grow" />
            {isActive ? <span className="ok small">Active</span> : <Button disabled={running || saving || dirty(saved.name)} title={dirty(saved.name) ? 'Save first' : ''} onClick={use}>Use this material</Button>}
            {dirty(saved.name) && <Button variant="ghost" onClick={() => clearDraft(saved.name)}>Discard</Button>}
            <Button variant="primary" disabled={!dirty(saved.name) || saving || running || !p.name.trim()} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
          </div>
        </div>
      </div>
    </Sheet>
  )
}
