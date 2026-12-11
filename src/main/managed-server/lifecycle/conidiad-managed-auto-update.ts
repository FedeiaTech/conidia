import {
  planManagedConidiadAutoUpdate,
  type ManagedConidiadAutoUpdateSkip
} from './conidiad-managed-update-decision'
import { ConidiadCrashLoopError } from './conidiad-managed-crash-loop'
import { materializeConidiadArtifact } from '../../conidiad/artifact-slots/conidiad-artifact-materializer'
import {
  ConidiadArtifactsUnavailableError,
  ConidiadHostUnsupportedError
} from '../../conidiad/diagnostics/conidiad-host-unavailable'
import { findIncompleteManagedConidiadMigration } from './conidiad-managed-migration-status'
import { CONIDIAD_ACTIVATION_FENCE_BUSY_CODE } from '../activation/conidiad-activation-fence-hold'
import { resolveLinkedConidiadContext } from './conidiad-managed-runtime-context'
import { runManagedConidiadUpdate } from './conidiad-runtime-maintenance'
import { withManagedConidiadLifecycle } from './conidiad-managed-lifecycle'
import type { ConidiadUpdateDeferCode } from '../activation/conidiad-update-plan'
import { readLocalFullVersion } from '../install/remote-versioned-install'

export type ManagedConidiadAutoUpdateOutcome =
  | { outcome: 'skipped'; reason: ManagedConidiadAutoUpdateSkip }
  | { outcome: 'updated'; activeVersion: string }
  | { outcome: 'deferred'; code: string; reason: string }
  /** Candidate rejection or update failure; consult host state before assuming the incumbent serves. */
  | { outcome: 'failed'; reason: string }

const WAITING_CODES: ReadonlySet<string> = new Set<
  ConidiadUpdateDeferCode | typeof CONIDIAD_ACTIVATION_FENCE_BUSY_CODE
>([
  CONIDIAD_ACTIVATION_FENCE_BUSY_CODE,
  'conidiad_update_terminals_running',
  'conidiad_update_terminal_census_unavailable',
  'conidiad_update_strands_live_terminals',
  'conidiad_update_daemon_protocol_unverifiable',
  'conidiad_update_ends_in_process_terminals'
])

/** Temporary deferrals retry on later connects; interrupted activations require recovery. */
export function isWaitingConidiadUpdateDeferral(code: string): boolean {
  return WAITING_CODES.has(code)
}

export async function autoUpdateManagedConidiadEnvironment(
  userDataPath: string,
  args: {
    environmentId: string
    appVersion: string
    /** Read under the lifecycle lock to observe prior overlapping attempts. */
    failedBefore: () => boolean
    onUpdating: () => void
  }
): Promise<ManagedConidiadAutoUpdateOutcome> {
  return await withManagedConidiadLifecycle(userDataPath, args.environmentId, async (managed) => {
    // Restarting during migration would race cutover staging.
    if (findIncompleteManagedConidiadMigration(userDataPath, managed.environment.id)) {
      return { outcome: 'skipped', reason: 'migrating' }
    }
    const context = await resolveLinkedConidiadContext(managed.environment, managed.deployment)
    const candidateVersion = await bundledManagedConidiadVersion(context.serverTarget)
    const plan = planManagedConidiadAutoUpdate({
      record: context.activationRecord,
      candidateVersion,
      appVersion: args.appVersion,
      failedBefore: args.failedBefore()
    })
    if (plan.action === 'skip') {
      return { outcome: 'skipped', reason: plan.reason }
    }
    args.onUpdating()
    let lockedSkip: ManagedConidiadAutoUpdateSkip | null = null
    try {
      const result = await runManagedConidiadUpdate(userDataPath, managed, context, {
        // Another desktop may activate or stop a newer build during upload; recheck under the fence.
        admitRecord: (record) => {
          const locked = planManagedConidiadAutoUpdate({
            record,
            candidateVersion,
            appVersion: args.appVersion,
            failedBefore: false
          })
          if (locked.action === 'update') {
            return null
          }
          lockedSkip = locked.reason
          return `Auto-update skipped under the host fence: ${locked.reason}.`
        }
      })
      if (lockedSkip) {
        return { outcome: 'skipped', reason: lockedSkip }
      }
      if (result.outcome !== 'deferred') {
        return { outcome: 'updated', activeVersion: result.activeVersion }
      }
      return isWaitingConidiadUpdateDeferral(result.code)
        ? { outcome: 'deferred', code: result.code, reason: result.reason }
        : { outcome: 'failed', reason: result.reason }
    } catch (error) {
      // The host already runs this build; the brake's reason shows on its server status instead.
      if (error instanceof ConidiadCrashLoopError) {
        return { outcome: 'skipped', reason: 'current' }
      }
      return { outcome: 'failed', reason: error instanceof Error ? error.message : String(error) }
    }
  })
}

type ConidiadTarget = Parameters<typeof materializeConidiadArtifact>[0]

// Packaged templates cannot change during this session; avoid repeated hashing.
const bundledVersions = new Map<ConidiadTarget, Promise<string | null>>()

/** This build's conidiad version for `target`; null when the build bundles none for it. */
export function bundledManagedConidiadVersion(target: ConidiadTarget): Promise<string | null> {
  let version = bundledVersions.get(target)
  if (!version) {
    version = materializeConidiadArtifact(target).then(readLocalFullVersion, (error: unknown) => {
      if (
        error instanceof ConidiadHostUnsupportedError ||
        error instanceof ConidiadArtifactsUnavailableError
      ) {
        return null
      }
      throw error
    })
    // A transient local failure must not stick for the session.
    version.catch(() => bundledVersions.delete(target))
    bundledVersions.set(target, version)
  }
  return version
}
