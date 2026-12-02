import type { Meta, StoryObj } from '@storybook/react-vite'
import { Columns } from './Columns'

const meta = { title: 'Components/Columns', component: Columns, parameters: { layout: 'padded' } } satisfies Meta<typeof Columns>
export default meta

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Columns {...args}>
      <div style={{ background: '#1f2026', padding: 16 }}>Left</div>
      <div style={{ background: '#1f2026', padding: 16 }}>Right</div>
    </Columns>
  ),
}
