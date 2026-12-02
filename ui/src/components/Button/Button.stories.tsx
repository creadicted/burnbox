import type { Meta, StoryObj } from '@storybook/react-vite'
import { Button } from './Button'
import { IconFlame, IconHome } from '../icons'

const meta = {
  title: 'Components/Button',
  component: Button,
  args: { children: 'Button' },
  argTypes: { onClick: { action: 'clicked' } },
} satisfies Meta<typeof Button>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Primary: Story = { args: { variant: 'primary' } }
export const Fire: Story = { args: { variant: 'fire', children: 'Start', icon: <IconFlame size={18} /> } }
export const Danger: Story = { args: { variant: 'danger', children: 'Stop' } }
export const Ghost: Story = { args: { variant: 'ghost' } }
export const Small: Story = { args: { size: 'sm' } }
export const WithIcon: Story = { args: { icon: <IconHome size={18} />, children: 'Home' } }
export const Disabled: Story = { args: { disabled: true } }
export const AllVariants: Story = {
  render: (args) => (
    <div style={{ display: 'flex', gap: 10 }}>
      {(['default', 'primary', 'fire', 'danger', 'ghost'] as const).map((v) => <Button key={v} {...args} variant={v}>{v}</Button>)}
    </div>
  ),
}
