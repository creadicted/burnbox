import type { Meta, StoryObj } from '@storybook/react-vite'
import { PickItem, PickList } from './PickList'
import { Button } from '../Button/Button'
import { Badge } from '../Badge/Badge'

const meta = { title: 'Components/PickList', component: PickList, decorators: [(Story) => <div style={{ width: 420 }}><Story /></div>] } satisfies Meta<typeof PickList>
export default meta

export const Default: StoryObj<typeof meta> = {
  render: () => (
    <PickList>
      <PickItem selected>
        <div className="grow"><b>/dev/ttyUSB0</b><Badge tone="ok">looks like a laser</Badge><div className="muted small">USB 1a86:7523</div></div>
        <Button size="sm" variant="ghost">Reconnect</Button>
      </PickItem>
      <PickItem fresh>
        <div className="grow"><b>/dev/ttyACM0</b><Badge tone="new">new</Badge></div>
        <Button size="sm">Connect</Button>
      </PickItem>
      <PickItem>
        <div className="grow"><b>Simulator</b></div>
        <Button size="sm">Connect</Button>
      </PickItem>
    </PickList>
  ),
}
