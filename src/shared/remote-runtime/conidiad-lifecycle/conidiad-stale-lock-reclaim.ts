/** Explicit lock recovery for cases automatic startup cannot judge, such as shared-home reboot.
 * Dependency-free so clients, CLI and launcher share the command/result. */
import { quotePosixShellUnlessPlain } from '../../shell/launch/shell-argument-quoting'
import { isBunCompiledExecutable } from '../../runtime/bun-compiled-executable'

export const CONIDIAD_RECLAIM_STALE_LOCK_FLAG = '--reclaim-stale-lock'
export const CONIDIAD_STALE_LOCK_DATA_ROOT_FLAG = '--data-root'
/** Pin confirmation to dry-run evidence. Clients probe this flag in bundles; reclaim alone cannot confirm safely. */
export const CONIDIAD_STALE_LOCK_EXPECT_NONCE_FLAG = '--expect-nonce'

/** `--json` prints one of these; the exit code names the status too. */
export type ConidiadStaleLockReclaimStatus = 'none' | 'eligible' | 'refused' | 'reclaimed'

export type ConidiadStaleLockEvidence = {
  pid: number
  host: string
  bootId: string
  currentBootId: string
  ageMinutes: number
  /** The record's own nonce, for `--expect-nonce`; absent from builds before the pin. */
  nonce?: string
}

// Why `none` is not 0: a command pointed at the wrong data root must never read as a recovery.
export const CONIDIAD_STALE_LOCK_RECLAIM_EXIT_CODES: Record<
  ConidiadStaleLockReclaimStatus,
  number
> = {
  reclaimed: 0,
  refused: 1,
  eligible: 2,
  none: 4
}

/** Managed hosts lack conidia/conidiad on PATH, so pasteable hints must name the holder’s runtime, entry and data root. */
export type ConidiadReclaimHintRuntime = { execPath: string; entry: string | undefined }

export function conidiadStaleLockReclaimCommand(
  dataRoot: string,
  runtime: ConidiadReclaimHintRuntime | null
): string {
  const program =
    runtime?.entry && isBunCompiledExecutable(runtime.entry)
      ? quotePosixShellUnlessPlain(runtime.execPath)
      : runtime?.entry
        ? `${quotePosixShellUnlessPlain(runtime.execPath)} ${quotePosixShellUnlessPlain(runtime.entry)}`
        : 'conidia serve'
  return `${program} ${CONIDIAD_RECLAIM_STALE_LOCK_FLAG} ${CONIDIAD_STALE_LOCK_DATA_ROOT_FLAG} ${quotePosixShellUnlessPlain(dataRoot)}`
}
