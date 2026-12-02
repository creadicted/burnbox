import type { Meta, StoryObj } from '@storybook/react-vite'
import { Toast } from './Toast'

const meta = { title: 'Components/Toast', component: Toast, parameters: { layout: 'fullscreen' }, decorators: [(S) => <div style={{ position: 'relative', height: 120 }}><S /></div>], args: { children: 'Plywood 3 mm loaded' } } satisfies Meta<typeof Toast>
export default meta
type Story = StoryObj<typeof meta>

export const Info: Story = {}
export const Error: Story = { args: { tone: 'error', children: 'Job does not fit on the bed', onClose: () => {} } }
