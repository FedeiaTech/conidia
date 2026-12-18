import type {
  ArtifactKind,
  ArtifactRecord,
  SaveArtifactContentInput,
  SaveArtifactInput
} from './artifact-types'

export type ArtifactResult<T> = { ok: true; value: T } | { ok: false; error: string }

/** Inline preview content; html, pdf and other kinds open in the system app instead. */
export type ArtifactPreview =
  | { kind: Extract<ArtifactKind, 'markdown' | 'text'>; text: string; truncated: boolean }
  | { kind: 'image'; dataUrl: string }
  | { kind: 'external' }

export type ArtifactExportResult = { status: 'saved'; path: string } | { status: 'canceled' }

export type ArtifactsApi = {
  list: () => Promise<ArtifactRecord[]>
  save: (input: SaveArtifactInput) => Promise<ArtifactResult<ArtifactRecord>>
  saveContent: (input: SaveArtifactContentInput) => Promise<ArtifactResult<ArtifactRecord>>
  rename: (args: { id: string; name: string }) => Promise<ArtifactResult<ArtifactRecord>>
  setTags: (args: { id: string; tags: string[] }) => Promise<ArtifactResult<ArtifactRecord>>
  remove: (args: { id: string }) => Promise<ArtifactResult<null>>
  preview: (args: { id: string }) => Promise<ArtifactResult<ArtifactPreview>>
  open: (args: { id: string }) => Promise<ArtifactResult<null>>
  reveal: (args: { id: string }) => Promise<ArtifactResult<null>>
  export: (args: { ids: string[] }) => Promise<ArtifactResult<ArtifactExportResult>>
}

export const ARTIFACTS_IPC_CHANNELS = [
  'artifacts:list',
  'artifacts:save',
  'artifacts:saveContent',
  'artifacts:rename',
  'artifacts:setTags',
  'artifacts:remove',
  'artifacts:preview',
  'artifacts:open',
  'artifacts:reveal',
  'artifacts:export'
] as const
