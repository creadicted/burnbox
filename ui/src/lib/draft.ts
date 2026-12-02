import type { Config } from './api'

/** Props of a form that edits a draft of the device config. */
export type DraftProps = { draft: Config; setDraft: (c: Config) => void }
