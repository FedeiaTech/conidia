// Validate blob contents before commit; install only advertised kinds after durable commit.
import { servesWslMovedPaneHistory } from '../../../conidiad/migration/conidiad-migration-wsl-destination'
import { readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ConidiadMigrationBlobKind } from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import type { ConidiadMigrationManifest } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'
import {
  CONIDIAD_MIGRATION_TERMINAL_RESTORE_HINTS_KEY,
  parseConidiadMigrationTerminalRestoreHintsText,
  type ConidiadMigrationTerminalRestoreHint
} from '../../../../shared/conidiad-migration/conidiad-migration-terminal-restore-hints'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getConidiadMigrationReceivedBlobPath,
  stagedConidiadMigrationBlobFiles
} from './conidiad-migration-blob-staging'
import {
  conidiadMigrationStagingKey,
  type ConidiadMigrationRequestIdentity
} from './conidiad-migration-staged-file'
import {
  assertConidiadMigrationShellHistoryValid,
  installConidiadMigrationShellHistory
} from '../terminal-history/conidiad-shell-history-installer'
import {
  assertConidiadMigrationTerminalHistoryValid,
  installConidiadMigrationTerminalHistory
} from '../terminal-history/conidiad-terminal-history-installer'
import type {
  ConidiadTerminalRestoreHintPlacement,
  ConidiadTerminalRestoreHintStore
} from '../terminal-history/conidiad-terminal-restore-hint-store'

type ConidiadMigrationStagedBlobFile = {
  key: string
  path: string
  manifest: ConidiadMigrationManifest
}

type ConidiadMigrationBlobContentCheck = (file: ConidiadMigrationStagedBlobFile) => void

const UTF8 = new TextDecoder('utf-8', { fatal: true })

const BLOB_CONTENT_CHECKS: Partial<Record<ConidiadMigrationBlobKind, ConidiadMigrationBlobContentCheck>> =
  {
    'terminal-restore-hints': ({ path }) => {
      parseConidiadMigrationTerminalRestoreHintsText(decodeUtf8(readFileSync(path)))
    },
    'shell-history': ({ key, path, manifest }) => {
      assertConidiadMigrationShellHistoryValid(key, path, manifest.payload)
    },
    'terminal-history': ({ key, path, manifest }) => {
      assertConidiadMigrationTerminalHistoryValid(key, path, manifest)
    }
  }

/** Reject malformed content before commit while the source still owns everything. */
export function assertConidiadMigrationBlobContentsValid(
  manifest: ConidiadMigrationManifest,
  root: string
): void {
  for (const { descriptor, path } of stagedConidiadMigrationBlobFiles(manifest, root)) {
    const check = BLOB_CONTENT_CHECKS[descriptor.blobKind]
    if (!check) {
      continue
    }
    try {
      check({ key: descriptor.key, path, manifest })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`conidiad_migration_blob_content_invalid:${descriptor.blobKind}:${reason}`)
    }
  }
}

export type ConidiadMigrationBlobInstall = {
  migration: ConidiadMigrationRequestIdentity
  root: string
  terminalRestoreHints: ConidiadTerminalRestoreHintStore
  /** This host's getHistoryRoot(). */
  shellHistoryRoot: string
  /** This host's `getDaemonHistoryDir()`, where its terminals' checkpoints live. */
  terminalHistoryRoot: string
  /** The shell binary a new pane on this host would actually run. */
  paneShellPath: () => string
  /** Defer without runtime evidence: shells surviving a restart could overwrite installed history. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
  deferredShellHistoryWorktreeIds: Set<string>
  paneWorktreeId: (paneKey: string) => string | null
  /** The workspace's folder on this host, or null when it is not here. */
  workspacePath: (worktreeId: string) => string | null
  now: number
}

/** Retain failed blobs for retry; installed-migration markers prevent consumed hints from reviving. */
export function installConidiadMigrationReceivedBlobs(install: ConidiadMigrationBlobInstall): void {
  let firstError: unknown = null
  // Keep failures independent so other blob kinds can still install.
  for (const installKind of [
    installTerminalRestoreHints,
    installShellHistory,
    installTerminalHistory,
    removeImportedAutomationRunHistory
  ]) {
    try {
      installKind(install)
    } catch (error) {
      firstError ??= error
    }
  }
  if (firstError !== null) {
    throw firstError
  }
}

// The durable commit already holds these runs; the blob only served that commit.
function removeImportedAutomationRunHistory(install: ConidiadMigrationBlobInstall): void {
  rmSync(
    getConidiadMigrationReceivedBlobPath(install.root, install.migration, {
      blobKind: 'automation-run-history',
      key: 'migration'
    }),
    { force: true }
  )
}

function installTerminalHistory(install: ConidiadMigrationBlobInstall): void {
  // Only a WSL host advertises terminal history, so no other destination should hold any.
  if (!servesWslMovedPaneHistory()) {
    return
  }
  installConidiadMigrationTerminalHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.terminalHistoryRoot,
    paneWorktreeId: install.paneWorktreeId,
    workspacePath: install.workspacePath,
    now: install.now
  })
}

function installShellHistory(install: ConidiadMigrationBlobInstall): void {
  if (!install.worktreeHasLiveShells) {
    return
  }
  installConidiadMigrationShellHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.shellHistoryRoot,
    paneShellPath: install.paneShellPath,
    worktreeHasLiveShells: install.worktreeHasLiveShells,
    deferredWorktreeIds: install.deferredShellHistoryWorktreeIds,
    now: install.now
  })
}

function installTerminalRestoreHints(install: ConidiadMigrationBlobInstall): void {
  const path = getConidiadMigrationReceivedBlobPath(install.root, install.migration, {
    blobKind: 'terminal-restore-hints',
    key: CONIDIAD_MIGRATION_TERMINAL_RESTORE_HINTS_KEY
  })
  let bytes: Buffer
  try {
    bytes = readFileSync(path)
  } catch {
    return
  }
  const migrationKey = conidiadMigrationStagingKey(install.migration)
  if (!install.terminalRestoreHints.hasInstalledMigration(migrationKey)) {
    try {
      const document = parseConidiadMigrationTerminalRestoreHintsText(decodeUtf8(bytes))
      install.terminalRestoreHints.install(
        { migrationKey, migrationId: install.migration.migrationId },
        placeHints(document.hints, install.paneWorktreeId),
        install.now
      )
    } catch (error) {
      if (!isHintFormatError(error)) {
        throw error
      }
      // Pre-commit validation passed; damaged hints can only fall back to the default folder now.
      console.error(
        `[conidiad-migration] dropped unreadable terminal restore hints for ${install.migration.migrationId}:`,
        error
      )
    }
  }
  rmSync(path, { force: true })
  syncDirectoryDurablySync(dirname(path))
}

// Drop hints whose panes have no worktree on this host.
function placeHints(
  hints: readonly ConidiadMigrationTerminalRestoreHint[],
  paneWorktreeId: (paneKey: string) => string | null
): ConidiadTerminalRestoreHintPlacement[] {
  return hints.flatMap((hint) => {
    const worktreeId = paneWorktreeId(hint.paneKey)
    return worktreeId ? [{ ...hint, worktreeId }] : []
  })
}

function decodeUtf8(bytes: Buffer): string {
  try {
    return UTF8.decode(bytes)
  } catch {
    throw new Error('conidiad_migration_terminal_restore_hints_not_utf8')
  }
}

function isHintFormatError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('conidiad_migration_terminal_restore_')
}
