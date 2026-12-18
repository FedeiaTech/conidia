/** A file the user saved from a colony into the local Artifacts library. */
export type ArtifactRecord = {
  id: string
  /** Display name; starts as the source file name and can be renamed. */
  name: string
  /** File name of the stored copy inside the library folder. */
  fileName: string
  kind: ArtifactKind
  sizeBytes: number
  /** Absolute path the file was copied from, kept for reference only. */
  sourcePath: string
  colonyId: string | null
  colonyName: string | null
  agent: string | null
  tags: string[]
  /** ISO timestamp of when the file was saved. */
  savedAt: string
}

export type ArtifactKind = 'markdown' | 'html' | 'image' | 'pdf' | 'text' | 'other'

export type SaveArtifactInput = {
  sourcePath: string
  colonyId?: string | null
  colonyName?: string | null
  agent?: string | null
}

/** A file read from a remote (SSH or paired host) colony, sent as its content. */
export type SaveArtifactContentInput = Omit<SaveArtifactInput, 'sourcePath'> & {
  /** Path on the remote host, kept for reference only. */
  sourcePath: string
  content: string
  encoding: 'utf8' | 'base64'
}

export const ARTIFACT_MAX_FILE_BYTES = 100 * 1024 * 1024

const KIND_BY_EXTENSION: Record<string, ArtifactKind> = {
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  html: 'html',
  htm: 'html',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  svg: 'image',
  bmp: 'image',
  pdf: 'pdf',
  txt: 'text',
  json: 'text',
  csv: 'text',
  log: 'text',
  yaml: 'text',
  yml: 'text',
  xml: 'text'
}

export function artifactKindForFileName(fileName: string): ArtifactKind {
  const dot = fileName.lastIndexOf('.')
  if (dot <= 0 || dot === fileName.length - 1) {
    return 'other'
  }
  return KIND_BY_EXTENSION[fileName.slice(dot + 1).toLowerCase()] ?? 'other'
}

/** Trims, lowercases and de-duplicates tags; drops empty ones. */
export function normalizeArtifactTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  for (const tag of tags) {
    const value = tag.trim().toLowerCase().slice(0, 40)
    if (value) {
      seen.add(value)
    }
  }
  return [...seen].slice(0, 20)
}
