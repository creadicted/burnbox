import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { SideMenu } from './SideMenu'

const items = [
  { id: 'laser', label: 'Laser' },
  { id: 'basic', label: 'Basic settings' },
  { id: 'checklist', label: 'Job checklist', sub: true },
  { id: 'camera', label: 'Camera' },
]

const meta = { title: 'Components/SideMenu', component: SideMenu, args: { items, value: 'laser', onChange: () => {} } } satisfies Meta<typeof SideMenu>
export default meta

function Demo(args: React.ComponentProps<typeof SideMenu>) {
  const [value, setValue] = useState(args.value)
  return <div style={{ width: 200 }}><SideMenu {...args} value={value} onChange={setValue} /></div>
}

export const Default: StoryObj<typeof meta> = { render: (args) => <Demo {...args} /> }
