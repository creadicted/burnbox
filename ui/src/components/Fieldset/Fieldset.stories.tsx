import type { Meta, StoryObj } from '@storybook/react-vite'
import { Fieldset } from './Fieldset'
import { Radio } from '../Radio/Radio'

const meta = {
  title: 'Components/Fieldset',
  component: Fieldset,
  args: {
    legend: 'Origin',
    children: ['Back left', 'Back right', 'Front left', 'Front right'].map((l) => <Radio key={l} name="origin" label={l} defaultChecked={l === 'Front left'} />),
  },
  decorators: [(Story) => <div style={{ width: 360 }}><Story /></div>],
} satisfies Meta<typeof Fieldset>
export default meta
export const Default: StoryObj<typeof meta> = {}
