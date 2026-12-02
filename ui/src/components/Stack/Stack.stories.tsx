import type { Meta, StoryObj } from '@storybook/react-vite'
import { Stack } from './Stack'

const meta = { title: 'Components/Stack', component: Stack, args: { gap: 12 } } satisfies Meta<typeof Stack>
export default meta

export const Default: StoryObj<typeof meta> = {
  render: (args) => (
    <Stack {...args}>
      <div>One</div><div>Two</div><div>Three</div>
    </Stack>
  ),
}
