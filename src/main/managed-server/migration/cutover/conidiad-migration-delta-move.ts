/** Journal only additions made after conversion to the same server; retain the full journal chain and source rows. Stage conflicts leave the changed mark and source intact; uncertain outcomes keep the journal for resume. */
import {
  CONIDIAD_MIGRATION_SOURCE_CUTOVER_VERSION,
  type ConidiadMigrationSourceCutover
} from '../../../../shared/conidiad-migration/conidiad-migration-source-cutover'
import type { ConidiadDeltaMoveResult } from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import { recordManagedConidiadMigration } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-conidiad-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import {
  abortConidiadMigrationCutover,
  commitConidiadMigrationDestination,
  type ConidiadMigrationCutoverContext,
  type ConidiadMigrationDestinationCatalog
} from './conidiad-migration-cutover-coordinator'
import {
  findConidiadMigrationSourceCutoverForTarget,
  listConidiadMigrationCutoverChainForTarget,
  removeConidiadMigrationSourceCutover,
  writeConidiadMigrationSourceCutover
} from '../../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import {
  committedConidiadMigrationChain,
  conidiadDeltaSourceStore,
  planConidiadDeltaMove,
  unfinishedConidiadDelta,
  type ConidiadDeltaMovePlan
} from './conidiad-migration-delta-plan'
import { assertConidiadMigrationRequestFits } from '../catalog/conidiad-migration-request-budget'
import { retainConidiadMigrationSource } from '../../../persistence/migrating-conidiad-catalog/retained-source/conidiad-migration-source-retention'
import {
  assessConidiadMigrationTerminals,
  type ConidiadMigrationTerminalVerdict,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from '../../../ssh/migration-source/conidiad-migration-terminal-gate'
import {
  currentConidiadSourceFingerprint,
  conidiadCatalogFingerprint,
  unmovedConidiadSourceRows,
  withKeptConidiadSourceRows
} from '../../../persistence/migrating-conidiad-catalog/retained-source/conidiad-retained-source'
import { collectConidiadMigrationSourceCatalog } from '../../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-source-catalog'
import type { SshTargetConidiadClaims } from '../../../ssh/targets/ssh-target-conidiad-claims'
import { conidiadMigrationRefusalReason } from './conidiad-migration-refusal-reason'
import { errorMessage } from '../../../../shared/errors/error-message'

type ConidiadDeltaMoveArgs = {
  userDataPath: string
  store: Store
  claims: SshTargetConidiadClaims
  target: SshTarget
  environment: KnownRuntimeEnvironment
  /** Build the destination after opening its tunnel: re-pairing during open can replace commit credentials. */
  connectDestination: () => Promise<ConidiadMigrationDestinationCatalog>
  /** Host census proves exit or identifies terminals preserved by the legacy bridge. */
  censusHost?: CensusHostRelayTerminals | null
  /** Serialize journal-through-commit with all other lifecycle changes to this host. */
  runTargetLifecycle: <T>(targetId: string, operation: () => Promise<T>) => Promise<T>
  now?: () => Date
}

export async function runConidiadDeltaMove(args: ConidiadDeltaMoveArgs): Promise<ConidiadDeltaMoveResult> {
  const { userDataPath, store, target } = args
  const now = args.now ?? (() => new Date())
  const plan = planConidiadDeltaMove(userDataPath, store, target, { now })
  // Capture baseline with the manifest before awaiting so both describe the same source.
  const planned = currentConidiadSourceFingerprint(store, target)
  if (!plan.resumes && plan.added.length === 0) {
    return refuse('conidiad_delta_nothing_new', 'An older build added nothing new to move.')
  }
  if (plan.blockers.length > 0) {
    return {
      ...refuse('conidiad_migration_preflight_blocked', conidiadMigrationRefusalReason(plan.blockers)),
      blockers: plan.blockers
    }
  }
  if (!plan.resumes) {
    // Reject before journaling or an unsendable delta could pin the fence permanently.
    assertConidiadMigrationRequestFits({ manifest: plan.manifest })
  }
  const terminals = await assessConidiadMigrationTerminals(store, target.id, args.censusHost)
  if (terminals.verdict !== 'exited' && terminals.verdict !== 'bridged') {
    return refuse('conidiad_migration_terminals', terminals.reason)
  }
  const settled: SettledTerminals = terminals
  retireProvenExitedLeases(store, target.id, terminals)
  return args.runTargetLifecycle(target.id, async () => {
    // Another move may have journaled or finished while waiting for the lifecycle lock.
    const changedAt = store.getSshTarget(target.id)?.conidiadFence?.sourceChangedAt
    const head = findConidiadMigrationSourceCutoverForTarget(userDataPath, target.id)
    if (!changedAt || head?.migrationId !== (plan.resumes ?? plan.head).migrationId) {
      return refuse('conidiad_delta_superseded', 'Another move of this host ran first.')
    }
    // Source remains writable before fencing; edits during census must not silently become the manifest's baseline.
    if (!plan.resumes && planned !== currentConidiadSourceFingerprint(store, target)) {
      return refuse(
        'conidiad_delta_source_changed',
        'This host changed while the move was starting. Try the move again.'
      )
    }
    const cutover = plan.resumes ?? journalDelta(args, plan, planned, settled, now)
    return commitDelta(args, plan, cutover, changedAt, now)
  })
}

type SettledTerminals = Extract<ConidiadMigrationTerminalVerdict, { verdict: 'exited' | 'bridged' }>

function journalDelta(
  args: ConidiadDeltaMoveArgs,
  plan: ConidiadDeltaMovePlan,
  planned: string,
  terminals: SettledTerminals,
  now: () => Date
): ConidiadMigrationSourceCutover {
  const timestamp = now().toISOString()
  const cutover: ConidiadMigrationSourceCutover = {
    version: CONIDIAD_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: plan.manifest.migrationId,
    phase: 'source-fenced',
    startedAt: timestamp,
    updatedAt: timestamp,
    destinationEnvironmentId: plan.environmentId,
    destinationName: plan.head.destinationName,
    sshTargetId: args.target.id,
    sshTargetGeneration: plan.head.sshTargetGeneration,
    manifestSha256: plan.manifest.manifestSha256,
    provenPtyIds: terminals.verdict === 'exited' ? terminals.provenPtyIds : [],
    // COMPAT(legacy-relay-bridge): a move leaves relay terminals running for the bridge too.
    ...(terminals.verdict === 'bridged' ? { bridgedPtyIds: terminals.bridgedPtyIds } : {}),
    supersedesMigrationId: plan.head.migrationId,
    // Retained rows must match the whole source captured with this manifest.
    sourceBaselineFingerprint: planned,
    manifest: plan.manifest
  }
  writeConidiadMigrationSourceCutover(args.userDataPath, cutover)
  return cutover
}

async function commitDelta(
  args: ConidiadDeltaMoveArgs,
  plan: ConidiadDeltaMovePlan,
  cutover: ConidiadMigrationSourceCutover,
  changedAt: string,
  now: () => Date
): Promise<ConidiadDeltaMoveResult> {
  const { userDataPath, store, target } = args
  // Clear the changed mark and freeze source for the move.
  store.updateSshTarget(target.id, { conidiadFence: { environmentId: plan.environmentId } })
  await args.claims.flush()
  // Record before any new/resumed commit so rollback cannot cross the migration.
  await recordManagedConidiadMigration(userDataPath, plan.environmentId, now().toISOString())
  let destination: ConidiadMigrationDestinationCatalog
  try {
    destination = await args.connectDestination()
  } catch (error) {
    // No request reached the server; keep the journal for later resume.
    await restoreChangedMark(args, cutover, changedAt)
    throw error
  }
  const context: ConidiadMigrationCutoverContext = {
    userDataPath,
    store: plan.source,
    freshSource: () => conidiadDeltaSourceStore(store, target, plan.moved, cutover.manifest),
    claims: args.claims,
    destination,
    now
  }
  try {
    const committed = await commitConidiadMigrationDestination(context, cutover.migrationId)
    if (committed.phase !== 'destination-committed' && committed.phase !== 'source-retired') {
      throw new Error(`conidiad_migration_commit_not_proven:${committed.phase}`)
    }
  } catch (error) {
    const released = await releaseUncommittedDelta(args, context, cutover, changedAt)
    if (released === 'released') {
      return refuse('conidiad_delta_refused_by_server', errorMessage(error))
    }
    if (released === 'kept') {
      throw error
    }
  }
  await retainConidiadMigrationSource(userDataPath, cutover.migrationId, store, now)
  return { outcome: 'moved', migrationId: cutover.migrationId }
}

/** Release only on proven destination absence; otherwise retain journal for resume. Restore the host's changed mark either way. */
async function releaseUncommittedDelta(
  args: ConidiadDeltaMoveArgs,
  context: ConidiadMigrationCutoverContext,
  cutover: ConidiadMigrationSourceCutover,
  changedAt: string
): Promise<'released' | 'committed' | 'kept'> {
  const restoreMark = (): Promise<void> => restoreChangedMark(args, cutover, changedAt)
  try {
    const result = await abortConidiadMigrationCutover(context, cutover.migrationId, async () => {
      // Restore the mark first so a crash during journal removal leaves a resumable marked host.
      await restoreMark()
      removeConidiadMigrationSourceCutover(args.userDataPath, cutover.migrationId)
    })
    return result.outcome === 'released' ? 'released' : 'committed'
  } catch {
    await restoreMark()
    return 'kept'
  }
}

async function restoreChangedMark(
  args: Pick<ConidiadDeltaMoveArgs, 'store' | 'claims'>,
  cutover: ConidiadMigrationSourceCutover,
  changedAt: string
): Promise<void> {
  args.store.updateSshTarget(cutover.sshTargetId, {
    conidiadFence: { environmentId: cutover.destinationEnvironmentId, sourceChangedAt: changedAt }
  })
  await args.claims.flush()
}

/** Keep older-build changes only in retained profile rows. */
export async function keepConidiadServerVersion(args: {
  userDataPath: string
  store: Store
  claims: SshTargetConidiadClaims
  target: SshTarget
}): Promise<void> {
  const environmentId = args.target.conidiadFence?.environmentId
  const chain = listConidiadMigrationCutoverChainForTarget(args.userDataPath, args.target.id)
  if (unfinishedConidiadDelta(chain)) {
    // Unfinished moves may already have copied rows; only commit/abort can decide.
    throw new Error('conidiad_delta_move_unfinished')
  }
  const head = committedConidiadMigrationChain(chain).at(-1)
  if (!environmentId || !args.target.conidiadFence?.sourceChangedAt || !head) {
    throw new Error('conidiad_delta_not_changed')
  }
  const current = collectConidiadMigrationSourceCatalog(args.store, args.target)
  const unmoved = unmovedConidiadSourceRows(current, committedConidiadMigrationChain(chain))
  writeConidiadMigrationSourceCutover(args.userDataPath, {
    ...withKeptConidiadSourceRows(head, unmoved),
    // Explicit reconcile accepts the current retained source as the new baseline.
    sourceBaselineFingerprint: conidiadCatalogFingerprint(current)
  })
  args.store.updateSshTarget(args.target.id, { conidiadFence: { environmentId } })
  await args.claims.flush()
}

function refuse(
  code: string,
  reason: string
): Extract<ConidiadDeltaMoveResult, { outcome: 'refused' }> {
  return { outcome: 'refused', code, reason }
}
