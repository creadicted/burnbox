import type { Meta, StoryObj } from '@storybook/react-vite'
import { Field } from './Field'
import { Input } from '../Input/Input'
import { Select } from '../Select/Select'

const meta = {
  title: 'Components/Field',
  component: Field,
  args: { label: 'Name', children: <Input placeholder="Ortur R2" /> },
  decorators: [(Story) => <div style={{ width: 300 }}><Story /></div>],
} satisfies Meta<typeof Field>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const WithHint: Story = { args: { hint: 'Shown in the header instead of the serial port.' } }
export const Inline: Story = { args: { label: 'Baud rate', inline: true, children: <Select><option>115200</option></Select> } }
