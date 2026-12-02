import type { Meta, StoryObj } from '@storybook/react-vite'
import { CheckList } from './CheckList'
import { Checkbox } from '../Checkbox/Checkbox'

const meta = { title: 'Components/CheckList', component: CheckList, decorators: [(Story) => <div style={{ width: 300 }}><Story /></div>] } satisfies Meta<typeof CheckList>
export default meta

export const Default: StoryObj<typeof meta> = {
  render: () => (
    <CheckList>
      {['Lid closed', 'Air assist on', 'Exhaust fan on', 'Eye protection on'].map((l) => <Checkbox key={l} label={l} />)}
    </CheckList>
  ),
}
