import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState } from 'react'
import { Stepper } from './Stepper'

const meta = { title: 'Components/Stepper', component: Stepper, args: { steps: ['Laser', 'Camera', 'Done'], current: 1 } } satisfies Meta<typeof Stepper>
export default meta

function Demo(args: React.ComponentProps<typeof Stepper>) {
  const [current, setCurrent] = useState(args.current)
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <Stepper {...args} current={current} onSelect={setCurrent} />
      <button onClick={() => setCurrent((c) => (c + 1) % args.steps.length)}>Next step</button>
    </div>
  )
}

export const Default: StoryObj<typeof meta> = { render: (args) => <Demo {...args} /> }
