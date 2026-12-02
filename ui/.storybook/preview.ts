import type { Preview } from '@storybook/react-vite'
import '../src/styles/base.css'

const preview: Preview = {
  parameters: {
    layout: 'centered',
    backgrounds: { options: { app: { name: 'app', value: '#0f1013' } } },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/i } },
  },
  initialGlobals: { backgrounds: { value: 'app' } },
  tags: ['autodocs'],
}

export default preview
