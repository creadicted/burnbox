import type { Meta, StoryObj } from '@storybook/react-vite'
import { Banner } from './Banner'
import { Button } from '../Button/Button'

const meta = { title: 'Components/Banner', component: Banner, parameters: { layout: 'fullscreen' } } satisfies Meta<typeof Banner>
export default meta
type Story = StoryObj<typeof meta>

export const Warning: Story = { args: { tone: 'warn', children: 'Laser mode ($32) is off.' } }
export const Danger: Story = { args: { tone: 'danger', children: 'Lost the connection to Burnbox. Retrying…' } }
export const WithActions: Story = {
  args: {
    tone: 'danger',
    children: (
      <>
        Alarm: hard limit triggered
        <span className="grow" />
        <Button size="sm">Home</Button>
        <Button size="sm" variant="ghost">Unlock</Button>
      </>
    ),
  },
}
