import type { Meta, StoryObj } from '@storybook/react-vite'
import { Sheet } from './Sheet'

const meta = { title: 'Components/Sheet', component: Sheet, parameters: { layout: 'fullscreen' }, args: { title: 'Machine', onClose: () => {}, children: <p style={{ padding: 20 }}>Sheet content</p> } } satisfies Meta<typeof Sheet>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Wide: Story = { args: { wide: true } }
export const Full: Story = { args: { full: true } }
