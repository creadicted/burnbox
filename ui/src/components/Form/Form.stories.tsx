import type { Meta, StoryObj } from '@storybook/react-vite'
import { Form } from './Form'
import { Checkbox } from '../Checkbox/Checkbox'
import { Columns } from '../Columns/Columns'
import { Field } from '../Field/Field'
import { Input } from '../Input/Input'

const meta = { title: 'Components/Form', component: Form, decorators: [(Story) => <div style={{ width: 520 }}><Story /></div>] } satisfies Meta<typeof Form>
export default meta

export const Default: StoryObj<typeof meta> = {
  render: () => (
    <Form>
      <h3>Framing</h3>
      <Checkbox label="Frame continuously" hint="Traces the outline until you press Stop." />
      <Columns>
        <Field label="Laser power while framing (%)"><Input type="number" defaultValue={1} /></Field>
        <Field label="Frame speed (mm/min)"><Input type="number" defaultValue={3000} /></Field>
      </Columns>
    </Form>
  ),
}
