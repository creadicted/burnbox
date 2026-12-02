import type { Meta, StoryObj } from '@storybook/react-vite'
import { NumField } from './NumField'

const meta = { title: 'Components/NumField', component: NumField, args: { label: 'X', unit: 'mm', defaultValue: 141.5 } } satisfies Meta<typeof NumField>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Large: Story = { args: { size: 'lg', label: 'S', unit: '%' } }
export const Disabled: Story = { args: { disabled: true } }
