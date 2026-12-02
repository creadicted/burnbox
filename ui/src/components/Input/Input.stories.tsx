import type { Meta, StoryObj } from '@storybook/react-vite'
import { Input } from './Input'

const meta = { title: 'Components/Input', component: Input, decorators: [(Story) => <div style={{ width: 260 }}><Story /></div>] } satisfies Meta<typeof Input>
export default meta
type Story = StoryObj<typeof meta>

export const Text: Story = { args: { placeholder: 'Ortur R2' } }
export const Number: Story = { args: { type: 'number', defaultValue: 10, min: 0, max: 100 } }
export const Range: Story = { args: { type: 'range', min: 20, max: 235, defaultValue: 128 } }
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Read only' } }
