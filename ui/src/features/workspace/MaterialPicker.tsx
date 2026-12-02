import { useEffect, useRef, useState } from 'react'
import { api, type ConfigResponse, type Preset } from '../../lib/api'
import { prefsOf, speedToUnit } from '../../lib/prefs'
import { Button, IconAdjustmentsHorizontal, IconBook, IconCheck, IconCopy, IconPencil, IconPlus, IconScissors, IconSearch, IconTestPipe } from '../../components'

const GROUPS = ['Wood', 'Plastic', 'Paper and leather', 'Stone and metal', 'Custom']

/** Material swatch: the preset's colour, with grain for wood. */
export function Swatch({ p, size = 36 }: { p: Preset; size?: number }) {
  return <span className={`mtile${p.grain ? ' grain' : ''}`} style={{ background: p.color || 'var(--plywood)', width: size, height: size }} />
}

type Props = {
  cfg: ConfigResponse; disabled: boolean
  onClose: () => void; onCfg: (c: ConfigResponse) => void; onNotify: (m: string, error?: boolean) => void
  onEdit: (name: string) => void; onGuide: () => void; onGrid: () => void
}

export function MaterialPicker({ cfg, disabled, onClose, onCfg, onNotify, onEdit, onGuide, onGrid }: Props) {
  const [q, setQ] = useState('')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const ref = useRef<HTMLDivElement>(null)
  const unit = prefsOf(cfg.config).speedUnit
  const active = cfg.config.activePreset

  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as Element).closest('.chip')) onClose() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', down)
    window.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', key) }
  }, [onClose])

  const pick = async (n: string) => {
    if (n === active) { onClose(); return }
    try { onCfg(await api.setActivePreset(n)); onNotify(`${n} loaded`); onClose() } catch (e) { onNotify((e as Error).message, true) }
  }
  const duplicate = async (p: Preset) => {
    const names = new Set(cfg.config.presets.map((x) => x.name))
    let n = `${p.name} copy`
    for (let i = 2; names.has(n); i++) n = `${p.name} copy ${i}`
    try {
      onCfg(await api.savePreset({ ...p, name: n, starting: false }).then(() => api.config()))
      onNotify(`${n} created`)
    } catch (e) { onNotify((e as Error).message, true) }
  }
  const create = async () => {
    const n = name.trim()
    if (!n) return
    try {
      await api.savePreset({ ...cfg.config.preset, name: n, category: 'Custom', starting: false, note: '' })
      onCfg(await api.setActivePreset(n))
      onNotify(`${n} created from ${cfg.config.preset.name}`)
      onClose()
    } catch (e) { onNotify((e as Error).message, true) }
  }

  const list = cfg.config.presets.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()))
  const op = (o: { power: number; speed: number; passes?: number; off?: boolean }) =>
    o.off ? 'none' : `${o.power} · ${speedToUnit(o.speed, unit)}${o.passes ? ` · ${o.passes}×` : ''}`

  return (
    <div className="mpop" ref={ref} role="dialog" aria-label="Material">
      <label className="msearch"><IconSearch size={16} /><input autoFocus placeholder="Search materials" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <div className="mlist">
        {GROUPS.map((g) => {
          const rows = list.filter((p) => (p.category || 'Custom') === g)
          if (!rows.length) return null
          return (
            <div key={g}>
              <small>{g}</small>
              {rows.map((p) => (
                <div key={p.name} className={`mrow${p.name === active ? ' on' : ''}`}>
                  <button type="button" className="mpick" disabled={disabled} onClick={() => pick(p.name)}>
                    <Swatch p={p} />
                    <span><b className="n">{p.name}</b>
                      <span className="d"><span><IconScissors size={12} />{op({ ...p.cut })}</span><span><IconPencil size={12} />{op({ ...p.score, passes: 0 })}</span></span>
                    </span>
                    {p.name === active && <IconCheck size={18} className="tick" />}
                  </button>
                  <span className="macts">
                    <button type="button" title="Edit" aria-label={`Edit ${p.name}`} onClick={() => onEdit(p.name)}><IconPencil size={15} />Edit</button>
                    <button type="button" title="Duplicate" aria-label={`Duplicate ${p.name}`} disabled={disabled} onClick={() => duplicate(p)}><IconCopy size={15} />Duplicate</button>
                  </span>
                </div>
              ))}
            </div>
          )
        })}
        {list.length === 0 && <p className="muted small" style={{ padding: 12 }}>No material matches “{q}”.</p>}
      </div>
      {naming ? (
        <form className="mfoot" onSubmit={(e) => { e.preventDefault(); create() }}>
          <input className="bb-input" autoFocus maxLength={60} placeholder={`Name (copies ${cfg.config.preset.name})`} value={name} onChange={(e) => setName(e.target.value)} />
          <Button size="sm" variant="primary" type="submit" disabled={!name.trim()}>Create</Button>
          <Button size="sm" variant="ghost" onClick={() => setNaming(false)}>Cancel</Button>
        </form>
      ) : (
        <div className="mfoot">
          <Button size="sm" icon={<IconPlus size={14} />} disabled={disabled} onClick={() => setNaming(true)}>New preset</Button>
          <Button size="sm" icon={<IconAdjustmentsHorizontal size={14} />} onClick={() => onEdit(active)}>Edit values</Button>
          <Button size="sm" icon={<IconTestPipe size={14} />} onClick={onGrid}>Test grid</Button>
          <Button size="sm" variant="ghost" icon={<IconBook size={14} />} onClick={onGuide}>Guide</Button>
        </div>
      )}
    </div>
  )
}
