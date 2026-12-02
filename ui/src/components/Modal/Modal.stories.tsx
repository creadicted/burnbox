import type { Meta, StoryObj } from '@storybook/react-vite'
import { Modal, ModalActions } from './Modal'
import { Button } from '../Button/Button'

const meta = {
  title: 'Components/Modal',
  component: Modal,
  parameters: { layout: 'fullscreen' },
  args: { onClose: () => {} },
  argTypes: { onClose: { action: 'closed' } },
} satisfies Meta<typeof Modal>
export default meta

export const Default: StoryObj<typeof meta> = {
  args: {
    title: 'drawing.svg',
    children: (
      <>
        <p className="muted small">120.0 × 80.0 mm. What should each color do?</p>
        <ModalActions>
          <Button variant="ghost">Cancel</Button>
          <Button variant="primary">Place on bed</Button>
        </ModalActions>
      </>
    ),
  },
}
