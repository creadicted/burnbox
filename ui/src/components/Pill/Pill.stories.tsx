import type { Meta, StoryObj } from '@storybook/react-vite'
import { Pill } from './Pill'

const meta = { title: 'Components/Pill', component: Pill, args: { children: 'Idle' } } satisfies Meta<typeof Pill>
export default meta
type Story = StoryObj<typeof meta>

export const Offline: Story = { args: { tone: 'off', children: 'Offline' } }
export const Idle: Story = { args: { tone: 'ok' } }
export const Running: Story = { args: { tone: 'run', children: 'Run' } }
export const Hold: Story = { args: { tone: 'hold', children: 'Hold' } }
export const Alarm: Story = { args: { tone: 'alarm', children: 'Alarm' } }
