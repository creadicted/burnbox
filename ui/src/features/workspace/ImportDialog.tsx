import type { ParsedSvg } from '../../lib/importers'
import { Button, Checkbox, Field, Input, Modal, ModalActions, Segmented, Stack } from '../../components'

export type Pending =
  | { kind: 'svg'; svg: ParsedSvg; text: string; drawingId?: string; ops: Record<string, 'cut' | 'engrave' | 'skip'> }
  | { kind: 'image'; file: File; img: HTMLImageElement; widthMM: number; invert: boolean; threshold: number; dither: boolean }

const OPS = [{ value: 'cut', label: 'Cut' }, { value: 'engrave', label: 'Engrave' }, { value: 'skip', label: 'Skip' }] as const

export function ImportDialog({ pending, setPending, onLoad, onCancel }: {
  pending: Pending; setPending: (p: Pending) => void; onLoad: () => void; onCancel: () => void
}) {
  return (
    <Modal title={pending.kind === 'svg' ? pending.svg.name : pending.file.name} onClose={onCancel}>
      {pending.kind === 'svg' ? (
        <Stack>
          <p className="muted small">{pending.svg.width.toFixed(1)} × {pending.svg.height.toFixed(1)} mm. What should each color do?</p>
          <ul className="colors">
            {pending.svg.colors.map((c) => (
              <li key={c}>
                <i style={{ background: c }} />
                <span className="mono grow">{c}</span>
                <Segmented aria-label={`What ${c} does`} options={OPS} value={pending.ops[c]}
                  onChange={(op) => setPending({ ...pending, ops: { ...pending.ops, [c]: op } })} />
              </li>
            ))}
          </ul>
        </Stack>
      ) : (
        <Stack>
          <Field label="Width in mm" hint={`Height: ${((pending.widthMM * pending.img.naturalHeight) / pending.img.naturalWidth).toFixed(1)} mm`}>
            <Input type="number" min={5} max={400} value={pending.widthMM} onChange={(e) => setPending({ ...pending, widthMM: +e.target.value })} />
          </Field>
          <Field label="Darkness threshold">
            <Input type="range" min={20} max={235} value={pending.threshold} onChange={(e) => setPending({ ...pending, threshold: +e.target.value })} />
          </Field>
          <Checkbox checked={pending.dither} onChange={(e) => setPending({ ...pending, dither: e.target.checked })} label="Dither (for photos)" />
          <Checkbox checked={pending.invert} onChange={(e) => setPending({ ...pending, invert: e.target.checked })} label="Invert" />
        </Stack>
      )}
      <ModalActions>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={onLoad}>Place on bed</Button>
      </ModalActions>
    </Modal>
  )
}
