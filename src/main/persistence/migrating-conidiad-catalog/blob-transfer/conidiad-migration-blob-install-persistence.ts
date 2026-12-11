import { CONIDIAD_MIGRATION_BLOB_KIND_CONTRACTS } from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type { ConidiadMigrationManifest } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import type { PersistedState } from '../../../../shared/conidia-profiles/persisted-state-types'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { getDaemonHistoryDir } from '../../../daemon/launch/daemon-launch-paths'
import { getHistoryRoot } from '../../../pty/history/terminal-history-paths'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  findConidiadMigrationImportReceipt,
  isConidiadMigrationCommitDurable
} from '../catalog-commit/conidiad-catalog-receipt-ledger'
import { installConidiadMigrationReceivedBlobs } from './conidiad-migration-blob-installers'
import { listConidiadMigrationReceivedBlobNames } from './conidiad-migration-blob-staging'
import type { ConidiadMigrationRequestIdentity } from './conidiad-migration-staged-file'

type ConidiadMigrationBlobInstallRuntime = Pick<
  StoreRuntimeState,
  | 'state'
  | 'conidiadMigrationBlobRoot'
  | 'conidiadTerminalRestoreHints'
  | 'paneShellPath'
  | 'deferredShellHistoryWorktreeIds'
  | 'writeGeneration'
  | 'lastDurableWriteGeneration'
  | 'conidiadMigrationCommitWriteGenerations'
>

type ClockOptions = { now?: () => Date }
type InstallOptions = ClockOptions & {
  /** Defer history installation while shells run in its worktree. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
}

const conidiadMigrationBlobInstallContext = Symbol('ConidiadMigrationBlobInstallPersistence')
type ConidiadMigrationBlobInstallContext = {
  runtime: ConidiadMigrationBlobInstallRuntime
}

export class ConidiadMigrationBlobInstallPersistence {
  readonly [conidiadMigrationBlobInstallContext]: ConidiadMigrationBlobInstallContext

  constructor(runtime: ConidiadMigrationBlobInstallRuntime) {
    this[conidiadMigrationBlobInstallContext] = { runtime }
  }

  /** Wait for durable commit or a restart could lose both the catalog and its consumed blobs. */
  installConidiadMigrationReceivedBlobs(
    manifest: ConidiadMigrationManifest,
    options: InstallOptions = {}
  ): void {
    const receipt = findConidiadMigrationImportReceipt(
      this[conidiadMigrationBlobInstallContext].runtime.state,
      manifest
    )
    if (receipt?.manifestSha256 !== manifest.manifestSha256) {
      return
    }
    installCommitted(this[conidiadMigrationBlobInstallContext].runtime, manifest, options)
  }

  /** Recover interrupted installs; disk-loaded receipts already prove durability. */
  installPendingConidiadMigrationReceivedBlobs(options: InstallOptions = {}): void {
    const { runtime } = this[conidiadMigrationBlobInstallContext]
    for (const receipt of [
      ...(runtime.state.conidiadMigrationImportReceipts ?? []),
      ...(runtime.state.conidiadMigrationEvictedReceipts ?? [])
    ]) {
      try {
        installCommitted(runtime, receipt, options)
      } catch (error) {
        console.error(
          `[conidiad-migration] installing received blobs for ${receipt.migrationId} failed:`,
          error
        )
      }
    }
  }

  /** Only the runtime installs pending shell history. */
  hasPendingConidiadMigrationShellHistory(): boolean {
    const { runtime } = this[conidiadMigrationBlobInstallContext]
    return [
      ...(runtime.state.conidiadMigrationImportReceipts ?? []),
      ...(runtime.state.conidiadMigrationEvictedReceipts ?? [])
    ].some((receipt) =>
      listConidiadMigrationReceivedBlobNames(
        runtime.conidiadMigrationBlobRoot,
        receipt,
        'shell-history'
      ).some((key) => CONIDIAD_MIGRATION_BLOB_KIND_CONTRACTS['shell-history'].key.test(key))
    )
  }

  installDeferredConidiadMigrationShellHistory(
    worktreeId: string,
    options: InstallOptions = {}
  ): void {
    const { runtime } = this[conidiadMigrationBlobInstallContext]
    if (runtime.deferredShellHistoryWorktreeIds.has(worktreeId)) {
      this.installPendingConidiadMigrationReceivedBlobs(options)
    }
  }

  /** Read without consuming. */
  peekConidiadMigrationTerminalRestoreHint(
    paneKey: string,
    worktreeId: string,
    options: ClockOptions = {}
  ): string | null {
    return this[conidiadMigrationBlobInstallContext].runtime.conidiadTerminalRestoreHints.peek(
      paneKey,
      worktreeId,
      clock(options)
    )
  }

  /** Consume after spawn, even if it used a different cwd. */
  consumeConidiadMigrationTerminalRestoreHint(paneKey: string, options: ClockOptions = {}): void {
    this[conidiadMigrationBlobInstallContext].runtime.conidiadTerminalRestoreHints.consume(
      paneKey,
      clock(options)
    )
  }
}

function installCommitted(
  runtime: ConidiadMigrationBlobInstallRuntime,
  migration: ConidiadMigrationRequestIdentity,
  options: InstallOptions
): void {
  if (!isConidiadMigrationCommitDurable(runtime, migration)) {
    return
  }
  installConidiadMigrationReceivedBlobs({
    migration,
    root: runtime.conidiadMigrationBlobRoot,
    terminalRestoreHints: runtime.conidiadTerminalRestoreHints,
    shellHistoryRoot: getHistoryRoot(),
    terminalHistoryRoot: getDaemonHistoryDir(),
    paneShellPath: () => runtime.paneShellPath(runtime.state.settings?.terminalDefaultShell),
    worktreeHasLiveShells: options.worktreeHasLiveShells,
    deferredShellHistoryWorktreeIds: runtime.deferredShellHistoryWorktreeIds,
    paneWorktreeId: (paneKey) => findPaneWorktreeId(runtime.state, paneKey),
    workspacePath: (worktreeId) => findWorkspacePath(runtime.state, worktreeId),
    now: clock(options)
  })
}

function clock(options: ClockOptions): number {
  return (options.now ?? (() => new Date()))().getTime()
}

// A git worktree id carries its path; a folder workspace's is on its record.
function findWorkspacePath(state: PersistedState, worktreeId: string): string | null {
  const separator = worktreeId.indexOf('::')
  if (separator > 0) {
    return worktreeId.slice(separator + 2) || null
  }
  return state.folderWorkspaces.find((folder) => folder.id === worktreeId)?.folderPath ?? null
}

// The commit merged the moved session in with its worktree ids unchanged.
function findPaneWorktreeId(state: PersistedState, paneKey: string): string | null {
  const tabId = parsePaneKey(paneKey)?.tabId
  if (!tabId) {
    return null
  }
  const sessions = [state.workspaceSession, ...Object.values(state.workspaceSessionsByHostId ?? {})]
  for (const session of sessions) {
    for (const [worktreeId, tabs] of Object.entries(session?.tabsByWorktree ?? {})) {
      if (tabs.some((tab) => tab.id === tabId)) {
        return worktreeId
      }
    }
  }
  return null
}
