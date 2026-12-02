import type { Meta, StoryObj } from '@storybook/react-vite'
import { IconButton } from './IconButton'
import { IconPlayerPause, IconSettings } from '../icons'

const meta = {
  title: 'Components/IconButton',
  component: IconButton,
  args: { label: 'Device settings', icon: <IconSettings size={18} /> },
  argTypes: { onClick: { action: 'clicked' } },
} satisfies Meta<typeof IconButton>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Ghost: Story = { args: { variant: 'ghost', size: 'sm' } }
export const Overlay: Story = {
  args: { variant: 'overlay', label: 'Pause camera', icon: <IconPlayerPause size={17} /> },
  decorators: [(Story) => <div style={{ background: '#345', padding: 24 }}><Story /></div>],
}
