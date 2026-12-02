import type { Meta, StoryObj } from '@storybook/react-vite'
import { ProgressBar } from './ProgressBar'

const meta = {
  title: 'Components/ProgressBar',
  component: ProgressBar,
  args: { value: 40, label: 'Job progress' },
  argTypes: { value: { control: { type: 'range', min: 0, max: 100 } } },
  decorators: [(Story) => <div style={{ width: 300 }}><Story /></div>],
} satisfies Meta<typeof ProgressBar>
export default meta
export const Default: StoryObj<typeof meta> = {}

export const TwoSegments: StoryObj<typeof meta> = {
  args: { segments: [{ value: 100, tone: 'engrave', grow: 0.4 }, { value: 30, tone: 'laser', grow: 0.6 }] },
}
