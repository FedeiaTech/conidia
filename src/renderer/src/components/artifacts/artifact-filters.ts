import type { ArtifactKind, ArtifactRecord } from '../../../../shared/artifacts/artifact-types'

/** `all` shows every colony; `none` shows files saved outside a colony. */
export type ArtifactColonyFilter = 'all' | 'none' | (string & {})

export type ArtifactFilterState = {
  query: string
  colonyId: ArtifactColonyFilter
  kind: ArtifactKind | 'all'
}

export function filterArtifacts(
  artifacts: readonly ArtifactRecord[],
  filters: ArtifactFilterState
): ArtifactRecord[] {
  const query = filters.query.trim().toLowerCase()
  return artifacts.filter((artifact) => {
    if (filters.kind !== 'all' && artifact.kind !== filters.kind) {
      return false
    }
    if (filters.colonyId === 'none' && artifact.colonyId !== null) {
      return false
    }
    if (
      filters.colonyId !== 'all' &&
      filters.colonyId !== 'none' &&
      artifact.colonyId !== filters.colonyId
    ) {
      return false
    }
    if (!query) {
      return true
    }
    return [artifact.name, artifact.colonyName ?? '', artifact.agent ?? '', ...artifact.tags].some(
      (field) => field.toLowerCase().includes(query)
    )
  })
}

export function colonyOptions(
  artifacts: readonly ArtifactRecord[]
): { id: string; name: string }[] {
  const byId = new Map<string, string>()
  for (const artifact of artifacts) {
    if (artifact.colonyId && !byId.has(artifact.colonyId)) {
      byId.set(artifact.colonyId, artifact.colonyName ?? artifact.colonyId)
    }
  }
  return [...byId]
    .map(([id, name]) => ({ id, name }))
    .sort((left, right) => left.name.localeCompare(right.name))
}

export function formatArtifactSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
