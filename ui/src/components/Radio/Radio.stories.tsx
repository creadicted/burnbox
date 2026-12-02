import type { Meta, StoryObj } from '@storybook/react-vite'
import { Radio } from './Radio'

const meta = { title: 'Components/Radio', component: Radio, args: { label: 'M8', name: 'air' } } satisfies Meta<typeof Radio>
export default meta
export const Default: StoryObj<typeof meta> = {}
