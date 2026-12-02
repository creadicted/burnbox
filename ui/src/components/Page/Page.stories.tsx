import type { Meta, StoryObj } from '@storybook/react-vite'
import { Page, PageFooter, PageHeader } from './Page'
import { Button } from '../Button/Button'
import { Card } from '../Card/Card'

const meta = { title: 'Components/Page', component: Page, parameters: { layout: 'fullscreen' } } satisfies Meta<typeof Page>
export default meta

export const Default: StoryObj<typeof meta> = {
  render: () => (
    <Page>
      <PageHeader title="Settings">
        <Button variant="ghost">Close</Button>
        <Button variant="primary">Save</Button>
      </PageHeader>
      <Card>Page content</Card>
      <PageFooter><span className="grow" /><Button>Next</Button></PageFooter>
    </Page>
  ),
}
