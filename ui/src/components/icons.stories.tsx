import type { Meta, StoryObj } from '@storybook/react-vite'
import * as icons from './icons'

// Every Tabler icon the app uses; add new ones to icons.ts.
const meta = { title: 'Foundations/Icons', parameters: { layout: 'padded' } } satisfies Meta
export default meta

export const All: StoryObj = {
  render: () => (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 130px)', gap: 16 }}>
      {Object.entries(icons).map(([name, Icon]) => (
        <div key={name} style={{ display: 'grid', justifyItems: 'center', gap: 6 }}>
          <Icon size={28} />
          <span className="muted small">{name}</span>
        </div>
      ))}
    </div>
  ),
}
