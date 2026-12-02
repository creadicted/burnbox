import type { Meta, StoryObj } from '@storybook/react-vite'
import { Dropzone } from './Dropzone'

const meta = {
  title: 'Components/Dropzone',
  component: Dropzone,
  args: { title: 'Open a file', description: 'SVG to cut or engrave, PNG/JPG to engrave, or G-code.' },
  argTypes: { onClick: { action: 'clicked' } },
  decorators: [(Story) => <div style={{ width: 300 }}><Story /></div>],
} satisfies Meta<typeof Dropzone>
export default meta
export const Default: StoryObj<typeof meta> = {}
