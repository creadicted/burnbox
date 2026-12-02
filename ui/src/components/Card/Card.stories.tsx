import type { Meta, StoryObj } from '@storybook/react-vite'
import { Card } from './Card'

const meta = { title: 'Components/Card', component: Card, args: { children: 'Card content', style: { width: 260 } } } satisfies Meta<typeof Card>
export default meta
export const Default: StoryObj<typeof meta> = {}
