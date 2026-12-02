import type { Meta, StoryObj } from '@storybook/react-vite'
import { Textarea } from './Textarea'

const meta = {
  title: 'Components/Textarea',
  component: Textarea,
  args: { rows: 4, defaultValue: 'Lid closed\nAir assist on' },
  decorators: [(Story) => <div style={{ width: 300 }}><Story /></div>],
} satisfies Meta<typeof Textarea>
export default meta
export const Default: StoryObj<typeof meta> = {}
