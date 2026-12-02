import type { Meta, StoryObj } from '@storybook/react-vite'
import { Select } from './Select'

const meta = {
  title: 'Components/Select',
  component: Select,
  args: { children: [<option key="1">115200</option>, <option key="2">250000</option>] },
  decorators: [(Story) => <div style={{ width: 200 }}><Story /></div>],
} satisfies Meta<typeof Select>
export default meta
export const Default: StoryObj<typeof meta> = {}
