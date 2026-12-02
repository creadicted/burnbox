import type { Meta, StoryObj } from '@storybook/react-vite'
import { JogPad } from './JogPad'

const meta = { title: 'Components/JogPad', component: JogPad, args: { onPress: () => {}, onRelease: () => {}, onHome: () => {} } } satisfies Meta<typeof JogPad>
export default meta
export const Default: StoryObj<typeof meta> = {}
export const Disabled: StoryObj<typeof meta> = { args: { disabled: true } }
