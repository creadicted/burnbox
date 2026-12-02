import type { Meta, StoryObj } from '@storybook/react-vite'
import { ToolButton } from './ToolButton'
import { IconSquareDashed } from '../icons'

const meta = {
  title: 'Components/ToolButton',
  component: ToolButton,
  args: { icon: <IconSquareDashed size={22} />, children: 'Zone' },
  argTypes: { onClick: { action: 'clicked' } },
} satisfies Meta<typeof ToolButton>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Active: Story = { args: { active: true } }
