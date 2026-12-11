/** Persist journal, fence, then profile flush before remote calls. Crashes may leave a non-authoritative stale journal; a fence without a journal requires destination evidence before release. */
import { randomUUID } from 'node:crypto'
import { getManagedConidiadFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-conidiad-ssh-owner'
import type { ConidiadMigrationBlocker } from '../../../shared/conidiad-migration/conidiad-migration-preflight'
import {
  CONIDIAD_MIGRATION_SOURCE_CUTOVER_VERSION,
  type ConidiadMigrationSourceCutover
} from '../../../shared/conidiad-migration/conidiad-migration-source-cutover'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { assertConidiadMigrationRequestFits } from '../../managed-server/migration/catalog/conidiad-migration-request-budget'
import { createConidiadMigrationManifest } from '../../persistence/migrating-conidiad-catalog/source/catalog/conidiad-migration-manifest-export'
import {
  findConidiadMigrationSourceCutoverForTarget,
  removeConidiadMigrationSourceCutover,
  writeConidiadMigrationSourceCutover
} from '../../persistence/migrating-conidiad-catalog/cutover-journals/conidiad-migration-cutover-journal'
import {
  confirmConidiadMigrationTerminalsUnderFence,
  type ConidiadMigrationTerminalVerdict
} from './conidiad-migration-terminal-gate'
import type { SshTargetConidiadClaims } from '../targets/ssh-target-conidiad-claims'
import {
  isBlockingConidiadMigrationBlocker,
  preflightConidiadMigrationExport,
  type ConidiadMigrationPreflightStore
} from '../targets/ssh-target-conidiad-preflight'
import { conidiadMigrationRefusalReason } from '../../managed-server/migration/cutover/conidiad-migration-refusal-reason'
import {
  preservesConidiadMigrationBridgedPanes,
  type ConidiadMigrationPaneLeasePredicate
} from './conidiad-migration-bridged-panes'

export const CONIDIAD_MIGRATION_LEAVE_BEHIND_TERMINALS = 'conidiad_migration_leave_behind_terminals'
export const CONIDIAD_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON =
  'Move anyway needs every terminal on this host closed first, and Conidia could not confirm they all exited. Close them, or end them on the host, then connect again.'

export type ConidiadMigrationFenceState =
  | { state: 'none' }
  | { state: 'fenced'; cutover: ConidiadMigrationSourceCutover }
  /** Empty-host deploys record provisioning intent instead of a migration journal. */
  | { state: 'owned-by-deploy'; environmentId: string }
  /** Unexplained ownership requires recovery, never automatic release. */
  | { state: 'fenced-unverifiable'; environmentId: string }
  /** Stale journals grant no staging authority. */
  | { state: 'stale-journal'; cutover: ConidiadMigrationSourceCutover }

/** Throws when the journal cannot be read: an unreadable record keeps the host fenced. */
export function resolveConidiadMigrationFence(
  userDataPath: string,
  target: SshTarget
): ConidiadMigrationFenceState {
  const cutover = findConidiadMigrationSourceCutoverForTarget(userDataPath, target.id)
  const ownerEnvironmentId = getManagedConidiadFenceEnvironmentId(target)
  if (cutover) {
    return ownerEnvironmentId === cutover.destinationEnvironmentId &&
      target.generation === cutover.sshTargetGeneration
      ? { state: 'fenced', cutover }
      : { state: 'stale-journal', cutover }
  }
  if (!ownerEnvironmentId) {
    return { state: 'none' }
  }
  return target.conidiadProvisioning
    ? { state: 'owned-by-deploy', environmentId: ownerEnvironmentId }
    : { state: 'fenced-unverifiable', environmentId: ownerEnvironmentId }
}

export type ConidiadMigrationFenceResult =
  | { outcome: 'fenced'; cutover: ConidiadMigrationSourceCutover; resumed: boolean }
  | {
      outcome: 'refused'
      verdict: 'live' | 'unverifiable'
      code: string
      reason: string
      blockers?: ConidiadMigrationBlocker[]
    }

export async function fenceConidiadMigrationSource(args: {
  userDataPath: string
  store: ConidiadMigrationPreflightStore
  claims: SshTargetConidiadClaims
  targetId: string
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: ConidiadMigrationTerminalVerdict
  isBridgedPaneLease?: ConidiadMigrationPaneLeasePredicate
  now?: () => Date
  signal?: AbortSignal
}): Promise<ConidiadMigrationFenceResult> {
  const target = args.store.getSshTarget(args.targetId)
  if (!target) {
    return refuse('unverifiable', 'conidiad_migration_target_not_found', 'The SSH host is gone.')
  }
  const existing = resolveConidiadMigrationFence(args.userDataPath, target)
  if (existing.state === 'fenced') {
    return existing.cutover.destinationEnvironmentId === args.destinationEnvironmentId
      ? { outcome: 'fenced', cutover: existing.cutover, resumed: true }
      : refuse('live', 'conidiad_migration_in_progress', 'Another migration holds this SSH host.')
  }
  if (existing.state !== 'none') {
    return refuse(
      'unverifiable',
      `conidiad_migration_${existing.state.replaceAll('-', '_')}`,
      fenceStateReason(existing)
    )
  }
  const proof = args.terminalProof
  if (proof.verdict !== 'exited' && proof.verdict !== 'bridged') {
    return refuse(proof.verdict, 'conidiad_migration_terminals', proof.reason)
  }
  const preflight = preflightConidiadMigrationExport(
    args.store,
    target.id,
    undefined,
    proof.verdict === 'bridged' ? proof.bridgedPtyIds : []
  )
  if (!preflight.claimable) {
    return {
      ...refuse(
        // Only a proven blocker reads live; one that is merely unanswered stays unverifiable.
        preflight.blockers
          .filter(isBlockingConidiadMigrationBlocker)
          .every((blocker) => blocker.category === 'live-or-unverifiable')
          ? 'unverifiable'
          : 'live',
        'conidiad_migration_preflight_blocked',
        conidiadMigrationRefusalReason(preflight.blockers)
      ),
      blockers: preflight.blockers
    }
  }
  const generation = args.claims.ensureGeneration(target.id)
  const now = (args.now ?? (() => new Date()))().toISOString()
  const manifest = createConidiadMigrationManifest(
    args.store,
    { ...target, generation },
    { migrationId: randomUUID(), destinationEnvironmentId: args.destinationEnvironmentId }
  )
  if (
    proof.verdict === 'bridged' &&
    target.managedServerLeaveBehind &&
    !preservesConidiadMigrationBridgedPanes(
      manifest.payload,
      args.store.getSshRemotePtyLeases(target.id),
      proof.bridgedPtyIds,
      args.isBridgedPaneLease
    )
  ) {
    return refuse(
      proof.relayVerdict,
      CONIDIAD_MIGRATION_LEAVE_BEHIND_TERMINALS,
      CONIDIAD_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON
    )
  }
  // Reject before journaling so an unsendable manifest cannot pin the fence.
  assertConidiadMigrationRequestFits({ manifest })
  const cutover: ConidiadMigrationSourceCutover = {
    version: CONIDIAD_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: manifest.migrationId,
    phase: 'source-fenced',
    startedAt: now,
    updatedAt: now,
    destinationEnvironmentId: args.destinationEnvironmentId,
    destinationName: args.destinationName,
    sshTargetId: target.id,
    sshTargetGeneration: generation,
    manifestSha256: manifest.manifestSha256,
    provenPtyIds: proof.verdict === 'exited' ? proof.provenPtyIds : [],
    ...(proof.verdict === 'bridged' ? { bridgedPtyIds: proof.bridgedPtyIds } : {}),
    // Capture before commit; this journaled export is the evidence of what the destination receives.
    manifest
  }
  writeConidiadMigrationSourceCutover(args.userDataPath, cutover)
  args.claims.fenceForMigration(target.id, args.destinationEnvironmentId, generation)
  await args.claims.flush(args.signal)
  // Recheck under fence for terminals started after the original proof.
  const underFence = confirmConidiadMigrationTerminalsUnderFence(
    args.store,
    target.id,
    args.terminalProof
  )
  if (underFence.verdict !== 'exited' && underFence.verdict !== 'bridged') {
    await releaseUnstagedFence(args, cutover)
    return refuse(underFence.verdict, 'conidiad_migration_terminals', underFence.reason)
  }
  return { outcome: 'fenced', cutover, resumed: false }
}

type FenceReleaseArgs = { userDataPath: string; claims: SshTargetConidiadClaims; signal?: AbortSignal }

async function releaseUnstagedFence(
  args: FenceReleaseArgs,
  cutover: ConidiadMigrationSourceCutover
): Promise<void> {
  if (cutover.phase !== 'source-fenced') {
    throw new Error('conidiad_migration_fence_release_after_stage')
  }
  await releaseConidiadMigrationFence(args, cutover)
}

/** Drop owner before journal so an interrupted release leaves a harmless stale journal, never unexplained ownership. */
export async function releaseConidiadMigrationFence(
  args: FenceReleaseArgs,
  cutover: ConidiadMigrationSourceCutover
): Promise<void> {
  args.claims.release(cutover.sshTargetId, cutover.destinationEnvironmentId)
  await args.claims.flush(args.signal)
  removeConidiadMigrationSourceCutover(args.userDataPath, cutover.migrationId)
}

/** Unregistered destinations could stage nothing; registered destinations must prove durable abort instead. */
export async function releaseUndeployedMigrationFence(args: {
  userDataPath: string
  claims: SshTargetConidiadClaims
  targetId: string
  isDestinationRegistered: (environmentId: string) => boolean | Promise<boolean>
  signal?: AbortSignal
}): Promise<'released' | 'none'> {
  const cutover = findConidiadMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  if (!cutover) {
    return 'none'
  }
  if (await args.isDestinationRegistered(cutover.destinationEnvironmentId)) {
    throw new Error('conidiad_migration_destination_registered')
  }
  await releaseUnstagedFence(args, cutover)
  return 'released'
}

function fenceStateReason(state: ConidiadMigrationFenceState): string {
  switch (state.state) {
    case 'owned-by-deploy':
      return 'Conidia already runs on this SSH host.'
    case 'fenced-unverifiable':
      return 'This SSH host is held for a migration whose record is missing. Recover it from this host’s Conidia server first.'
    case 'stale-journal':
      return 'A migration record names this SSH host but its fence is gone. Resolve that migration first.'
    case 'fenced':
    case 'none':
      return 'This SSH host is not in a state a migration can start from.'
  }
}

function refuse(
  verdict: 'live' | 'unverifiable',
  code: string,
  reason: string
): Extract<ConidiadMigrationFenceResult, { outcome: 'refused' }> {
  return { outcome: 'refused', verdict, code, reason }
}
