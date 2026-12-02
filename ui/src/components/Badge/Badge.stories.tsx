import type { Meta, StoryObj } from '@storybook/react-vite'
import { Badge } from './Badge'

const meta = { title: 'Components/Badge', component: Badge, args: { children: 'USB' } } satisfies Meta<typeof Badge>
export default meta
type Story = StoryObj<typeof meta>

export const Neutral: Story = {}
export const Ok: Story = { args: { tone: 'ok', children: 'looks like a laser' } }
export const New: Story = { args: { tone: 'new', children: 'new' } }
