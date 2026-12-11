import type {
  AiVaultScanIssue,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { aiVaultScanIssueText } from '../../../../shared/ai-vault/scanning/ai-vault-scan-issue-copy'
import { errorMessage } from '../../../../shared/errors/error-message'
import { locateForeignSqliteReaderEntry } from '../../../foreign-sqlite-readers/foreign-sqlite-reader-entry-path'
import { WorkerThreadRequestQueue } from '../../../worker-threads/worker-thread-request-queue'
import { spawnWorkerThread } from '../../../worker-threads/worker-thread-spawn'
import type { WorkerThreadFactory } from '../../../worker-threads/worker-thread-transport'
import { parseOpenCodeSqliteCaptureValue } from '../opencode/reader-transport/session-scanner-opencode-sqlite-worker-response'
import type {
  ConidiaJournalCaptureValue,
  ConidiaJournalDiscoveryRow,
  ConidiaJournalSqliteRequest,
  ConidiaJournalSqliteResponse
} from './conidia-journal-sqlite-protocol'

const DISCOVER_TIMEOUT_MS = 30_000
const PARSE_TIMEOUT_MS = 15_000
const CAPTURE_TIMEOUT_MS = 30_000
const IDLE_TEARDOWN_MS = 30_000
const MAX_CONSECUTIVE_DEATHS = 3

class ConidiaJournalWorkerUnavailableError extends Error {}

export class ConidiaJournalSqliteWorkerClient {
  private readonly requests: WorkerThreadRequestQueue<
    ConidiaJournalSqliteRequest,
    ConidiaJournalSqliteResponse
  >

  constructor(options: {
    workerFactory: WorkerThreadFactory
    log?: (message: string) => void
    idleTeardownMs?: number
  }) {
    const log = options.log ?? ((message: string) => console.warn(message))
    this.requests = new WorkerThreadRequestQueue({
      factory: options.workerFactory,
      idleTeardownMs: options.idleTeardownMs ?? IDLE_TEARDOWN_MS,
      queueCap: {
        maxQueuedCalls: 64,
        describeFull: () => 'Conidia journal SQLite reader queue is full.'
      },
      maxConsecutiveDeaths: MAX_CONSECUTIVE_DEATHS,
      createUnavailableError: (message) => new ConidiaJournalWorkerUnavailableError(message),
      describeTimeout: (ms) => `Conidia journal SQLite worker timed out after ${ms}ms`,
      describeExit: (code) => `Conidia journal SQLite worker exited with code ${code}`,
      describeCrashLoop: (lastError) =>
        `Conidia journal SQLite worker crashed repeatedly; skipping remaining sessions (${lastError})`,
      onUnavailable: (err) =>
        log(
          `Conidia journal SQLite worker unavailable; skipping journal history. ${errorMessage(err)}`
        )
    })
  }

  async discover(args: {
    dbPath: string
    folderWorkspacePathsById?: Readonly<Record<string, string>>
    issues: AiVaultScanIssue[]
    signal?: AbortSignal
  }): Promise<ConidiaJournalDiscoveryRow[]> {
    try {
      const response = await this.dispatch(
        (id) => ({
          id,
          kind: 'conidiaJournalDiscover',
          dbPath: args.dbPath,
          ...(args.folderWorkspacePathsById
            ? { folderWorkspacePathsById: args.folderWorkspacePathsById }
            : {})
        }),
        DISCOVER_TIMEOUT_MS,
        args.signal
      )
      if (response.kind !== 'conidiaJournalDiscover') {
        throw new Error('Unexpected Conidia journal discover response.')
      }
      args.issues.push(...response.value.issues)
      return response.value.rows
    } catch (err) {
      if (args.signal?.aborted) {
        throw err
      }
      args.issues.push({
        agent: 'devin',
        kind: 'scope',
        path: args.dbPath,
        ...(err instanceof ConidiaJournalWorkerUnavailableError
          ? aiVaultScanIssueText('openCodeScannerUnavailable')
          : aiVaultScanIssueText('openCodeScanIncomplete', { detail: errorMessage(err) }))
      })
      return []
    }
  }

  async parse(args: {
    dbPath: string
    conidiaSessionId: string
    platform: NodeJS.Platform
    fullFirstUserPrompt?: boolean
    folderWorkspacePathsById?: Readonly<Record<string, string>>
    signal?: AbortSignal
  }): Promise<AiVaultSession | null> {
    const response = await this.dispatch(
      (id) => ({
        id,
        kind: 'conidiaJournalParse',
        dbPath: args.dbPath,
        conidiaSessionId: args.conidiaSessionId,
        platform: args.platform,
        ...(args.fullFirstUserPrompt ? { fullFirstUserPrompt: true } : {}),
        ...(args.folderWorkspacePathsById
          ? { folderWorkspacePathsById: args.folderWorkspacePathsById }
          : {})
      }),
      PARSE_TIMEOUT_MS,
      args.signal
    )
    if (response.kind !== 'conidiaJournalParse') {
      throw new Error('Unexpected Conidia journal parse response.')
    }
    return response.value
  }

  async capture(args: {
    dbPath: string
    conidiaSessionId: string
    platform: NodeJS.Platform
    folderWorkspacePathsById?: Readonly<Record<string, string>>
    signal?: AbortSignal
  }): Promise<ConidiaJournalCaptureValue> {
    const response = await this.dispatch(
      (id) => ({
        id,
        kind: 'conidiaJournalCapture',
        dbPath: args.dbPath,
        conidiaSessionId: args.conidiaSessionId,
        platform: args.platform,
        ...(args.folderWorkspacePathsById
          ? { folderWorkspacePathsById: args.folderWorkspacePathsById }
          : {})
      }),
      CAPTURE_TIMEOUT_MS,
      args.signal
    )
    if (response.kind !== 'conidiaJournalCapture') {
      throw new Error('Unexpected Conidia journal capture response.')
    }
    return parseOpenCodeSqliteCaptureValue(response.value)
  }

  dispose(): void {
    this.requests.dispose()
  }

  private async dispatch(
    buildRequest: (id: number) => ConidiaJournalSqliteRequest,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<Extract<ConidiaJournalSqliteResponse, { ok: true }>> {
    const response = await this.requests.dispatch(buildRequest, timeoutMs, signal)
    if (!response.ok) {
      throw new Error(response.error)
    }
    return response
  }
}

let sharedClient: Promise<ConidiaJournalSqliteWorkerClient> | null = null
let reportedMissingBundle = false

export function getConidiaJournalSqliteClient(): Promise<ConidiaJournalSqliteWorkerClient> {
  if (sharedClient) {
    return sharedClient
  }
  const pending = locateForeignSqliteReaderEntry(__dirname).then((workerPath) => {
    if (!workerPath && sharedClient === pending) {
      sharedClient = null
    }
    if (workerPath) {
      reportedMissingBundle = false
    }
    return new ConidiaJournalSqliteWorkerClient({
      ...(workerPath ? {} : { log: reportMissingBundleOnce }),
      workerFactory: () => {
        if (!workerPath) {
          throw new Error(`Conidia journal SQLite worker entry not found under ${__dirname}`)
        }
        return spawnWorkerThread(workerPath, { name: 'conidia-foreign-sqlite-reader' })
      }
    })
  })
  sharedClient = pending
  return pending
}

function reportMissingBundleOnce(message: string): void {
  if (!reportedMissingBundle) {
    reportedMissingBundle = true
    console.warn(message)
  }
}

export async function discoverConidiaJournalRowsViaWorker(args: {
  dbPath: string
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  issues: AiVaultScanIssue[]
  signal?: AbortSignal
}): Promise<ConidiaJournalDiscoveryRow[]> {
  return (await getConidiaJournalSqliteClient()).discover(args)
}

export async function parseConidiaJournalSessionViaWorker(args: {
  dbPath: string
  conidiaSessionId: string
  platform: NodeJS.Platform
  fullFirstUserPrompt?: boolean
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  signal?: AbortSignal
}): Promise<AiVaultSession | null> {
  return (await getConidiaJournalSqliteClient()).parse(args)
}

export async function captureConidiaJournalSessionViaWorker(args: {
  dbPath: string
  conidiaSessionId: string
  platform: NodeJS.Platform
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  signal?: AbortSignal
}): Promise<ConidiaJournalCaptureValue> {
  return (await getConidiaJournalSqliteClient()).capture(args)
}
