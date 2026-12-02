import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { Segmented } from './Segmented'

const meta = {
  title: 'Components/Segmented',
  component: Segmented,
  args: { options: [{ value: 'cut', label: 'Cut' }, { value: 'engrave', label: 'Engrave' }, { value: 'skip', label: 'Skip' }], value: 'cut', onChange: () => {} },
} satisfies Meta<typeof Segmented>
export default meta

function Demo(args: React.ComponentProps<typeof Segmented>) {
  const [value, setValue] = useState<string | number>(args.value)
  return <Segmented {...args} value={value} onChange={setValue} />
}

export const Default: StoryObj<typeof meta> = { render: (args) => <Demo {...args} /> }

export const MonoNumbers: StoryObj<typeof meta> = {
  args: { mono: true, options: [0.1, 1, 10, 50].map((v) => ({ value: v, label: String(v) })), value: 10 },
  render: (args) => <Demo {...args} />,
}
