import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { Switch } from './Switch'

const meta = { title: 'Components/Switch', component: Switch, args: { label: 'Continuous jog' } } satisfies Meta<typeof Switch>
export default meta

function Demo(args: React.ComponentProps<typeof Switch>) {
  const [on, setOn] = useState(false)
  return <Switch {...args} checked={on} onChange={(e) => setOn(e.target.checked)} />
}

export const Default: StoryObj<typeof meta> = { render: (args) => <Demo {...args} /> }
export const Disabled: StoryObj<typeof meta> = { args: { disabled: true } }
