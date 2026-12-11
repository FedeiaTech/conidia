import type {
  AiVaultAgent,
  AiVaultScanIssue,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { extractString } from '../../../../shared/text/trimmed-string'
import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import type { TranscriptMessage } from '../../transcripts/session-transcript-consumers'

export type ConidiaJournalDiscoveryRow = {
  sessionId: string
  nativeId: string | null
  agent: AiVaultAgent
  cwd: string | null
  mtimeMs: number
  lastSequence: number
}

export type ConidiaJournalDiscoverValue = {
  rows: ConidiaJournalDiscoveryRow[]
  issues: AiVaultScanIssue[]
}

export type ConidiaJournalCaptureValue = {
  session: AiVaultSession | null
  messages: TranscriptMessage[]
}

export type ConidiaJournalDiscoverRequest = {
  id: number
  kind: 'conidiaJournalDiscover'
  dbPath: string
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type ConidiaJournalParseRequest = {
  id: number
  kind: 'conidiaJournalParse'
  dbPath: string
  conidiaSessionId: string
  platform: NodeJS.Platform
  fullFirstUserPrompt?: boolean
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type ConidiaJournalCaptureRequest = {
  id: number
  kind: 'conidiaJournalCapture'
  dbPath: string
  conidiaSessionId: string
  platform: NodeJS.Platform
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type ConidiaJournalSqliteRequest =
  | ConidiaJournalDiscoverRequest
  | ConidiaJournalParseRequest
  | ConidiaJournalCaptureRequest

export type ConidiaJournalSqliteResponse =
  | { id: number; ok: true; kind: 'conidiaJournalDiscover'; value: ConidiaJournalDiscoverValue }
  | { id: number; ok: true; kind: 'conidiaJournalParse'; value: AiVaultSession | null }
  | { id: number; ok: true; kind: 'conidiaJournalCapture'; value: ConidiaJournalCaptureValue }
  | { id: number; ok: false; error: string }

export function isConidiaJournalSqliteRequest(request: {
  kind: string
}): request is ConidiaJournalSqliteRequest {
  return (
    request.kind === 'conidiaJournalDiscover' ||
    request.kind === 'conidiaJournalParse' ||
    request.kind === 'conidiaJournalCapture'
  )
}

export function resolveConidiaJournalRecordCwd(
  launchDirectory: string | null,
  workspaceId: string | null,
  workspaceKind: string | null,
  folderWorkspacePathsById?: Readonly<Record<string, string>>
): string | null {
  if (launchDirectory) {
    return launchDirectory
  }
  if (!workspaceId) {
    return null
  }
  if (workspaceKind === 'folder') {
    return extractString(folderWorkspacePathsById?.[workspaceId])
  }
  return splitWorktreeIdForFilesystem(workspaceId)?.worktreePath ?? null
}
