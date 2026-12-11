import type { LegacyProofCounts } from './journal-legacy-retirement-state'
import { isSqliteCorruption, isSqliteStorageFailure } from '../../sqlite/sqlite-read-failure'
import {
  JournalLegacyRetentionError,
  type LegacySourceArtifact,
  type LegacySourceRefusalReason
} from './journal-legacy-retention-error'

type CountBucket = 'unknown' | '0' | '1_10' | '11_100' | '101_1000' | '1001_10000' | 'gt_10000'
type BytesBucket = 'unknown' | 'lt_100mb' | '100mb_1gb' | '1gb_10gb' | '10gb_50gb' | 'gte_50gb'
type DurationBucket = 'unknown' | 'lt_1s' | '1s_10s' | '10s_1m' | '1m_10m' | '10m_1h' | 'gte_1h'

type LegacyJournalRetirementStatus = {
  /** `proof_complete`: this build keeps a proven file. `proving`: stopped for `error`, tried again later. */
  outcome:
    | 'absent'
    | 'deferred'
    | 'refused'
    | 'proof_complete'
    | 'delete_failed'
    | 'deleted'
    | 'deleted_before'
    | 'proving'
  reason: LegacySourceRefusalReason | 'none'
  defer:
    | 'none'
    | 'not_owner'
    | 'no_version'
    | 'same_version'
    | 'not_reconciled'
    | 'unsupported_storage'
    | 'leftover_files'
  artifact: LegacySourceArtifact | 'unknown'
  error: 'none' | 'interrupted' | 'conversion' | 'storage' | 'pending' | 'other'
  deletes: boolean
  completeness: 'unknown' | 'partial' | 'complete'
  resumed: boolean
}

export type LegacyJournalRetirementEvent = LegacyJournalRetirementStatus & {
  chats_bucket: CountBucket
  newly_converted_bucket: CountBucket
  copies_bucket: CountBucket
  source_bytes_bucket: BytesBucket
  active_ms_bucket: DurationBucket
}

let observer: ((event: LegacyJournalRetirementEvent) => void) | undefined

/** Watches each new outcome alongside its log line. */
export function observeLegacyJournalRetirement(
  next: ((event: LegacyJournalRetirementEvent) => void) | undefined
): void {
  observer = next
}

export type LegacyJournalRetirementOutcome = LegacyJournalRetirementStatus & {
  counts: LegacyProofCounts | null
  sourceBytes: number | null
  activeMs: number | null
}

export function legacyJournalRetirementEvent(
  input: Partial<LegacyJournalRetirementOutcome> & Pick<LegacyJournalRetirementOutcome, 'deletes'>
): LegacyJournalRetirementEvent {
  const outcome: LegacyJournalRetirementOutcome = {
    outcome: 'deferred',
    reason: 'none',
    defer: 'none',
    artifact: 'unknown',
    completeness: 'unknown',
    resumed: false,
    counts: null,
    sourceBytes: null,
    activeMs: null,
    error: 'none',
    deletes: input.deletes,
    // Undefined optional fields keep their defaults so the event stays valid.
    ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
  }
  const { counts, sourceBytes, activeMs, ...fields } = outcome
  return {
    ...fields,
    chats_bucket: countBucket(counts?.chats),
    newly_converted_bucket: countBucket(counts?.newlyConverted),
    copies_bucket: countBucket(counts?.copies),
    source_bytes_bucket: bytesBucket(sourceBytes),
    active_ms_bucket: durationBucket(activeMs)
  }
}

export class LegacyJournalRetirementLaunchReport {
  reported = false

  defer(defer: 'not_owner' | 'no_version', deletes: boolean): void {
    if (!this.reported) {
      this.reported = true
      logLegacyJournalRetirement(legacyJournalRetirementEvent({ defer, deletes }))
    }
  }
}

/** The local log line: no content, paths or ids. */
function logLegacyJournalRetirement(event: LegacyJournalRetirementEvent): void {
  observer?.(event)
  console.warn(
    `[agent-session-journal] old chat journal: ${event.outcome}` +
      ` (reason ${event.reason}, defer ${event.defer}, error ${event.error}, artifact ${event.artifact},` +
      ` ${event.deletes ? 'deletes' : 'keeps'},` +
      ` ${event.completeness}${event.resumed ? ', resumed' : ''}, chats ${event.chats_bucket},` +
      ` size ${event.source_bytes_bucket}, took ${event.active_ms_bucket})`
  )
}

function countBucket(count: number | undefined): CountBucket {
  return count === undefined
    ? 'unknown'
    : count === 0
      ? '0'
      : count <= 10
        ? '1_10'
        : count <= 100
          ? '11_100'
          : count <= 1000
            ? '101_1000'
            : count <= 10_000
              ? '1001_10000'
              : 'gt_10000'
}

const MB = 1024 * 1024
function bytesBucket(bytes: number | null): BytesBucket {
  return bytes === null
    ? 'unknown'
    : bytes < 100 * MB
      ? 'lt_100mb'
      : bytes < 1024 * MB
        ? '100mb_1gb'
        : bytes < 10 * 1024 * MB
          ? '1gb_10gb'
          : bytes < 50 * 1024 * MB
            ? '10gb_50gb'
            : 'gte_50gb'
}

function durationBucket(ms: number | null): DurationBucket {
  return ms === null
    ? 'unknown'
    : ms < 1000
      ? 'lt_1s'
      : ms < 10_000
        ? '1s_10s'
        : ms < 60_000
          ? '10s_1m'
          : ms < 600_000
            ? '1m_10m'
            : ms < 3_600_000
              ? '10m_1h'
              : 'gte_1h'
}

/** Logs each distinct outcome once per launch, however often a retry repeats it. */
export class LegacyJournalRetirementReporter {
  private readonly logged = new Set<string>()

  constructor(private readonly deletes: () => boolean) {}

  report(fields: Partial<LegacyJournalRetirementOutcome>): void {
    const event = legacyJournalRetirementEvent({ ...fields, deletes: this.deletes() })
    const { active_ms_bucket: _active, ...distinct } = event
    const signature = JSON.stringify(distinct)
    if (!this.logged.has(signature)) {
      this.logged.add(signature)
      logLegacyJournalRetirement(event)
    }
  }
}

/**
 * What a failed attempt reports, by kind only: an error's text can name paths or chats. A refusal
 * reports at once; anything else is tried again, and a check still waiting to settle (a compare,
 * an older Conidia's writes) reads as pending.
 */
export function legacyProofFailureOutcome(
  error: unknown,
  { counts, resumed }: { counts: LegacyProofCounts | null; resumed: boolean },
  proven: boolean,
  stopping = false
): Partial<LegacyJournalRetirementOutcome> {
  const walked = {
    completeness: 'partial',
    counts,
    resumed
  } as const
  if (error instanceof JournalLegacyRetentionError) {
    return error.reason
      ? {
          outcome: 'refused',
          reason: error.reason,
          artifact: error.artifact ?? 'unknown',
          ...walked
        }
      : { outcome: 'proving', error: 'pending', ...walked }
  }
  // After a finished proof, only the removal itself (its commit or lock) can fail.
  // Quitting closes what the proof waits on, whatever that failure then says.
  const kind = stopping ? 'interrupted' : legacyProofErrorKind(error)
  return proven
    ? { outcome: 'delete_failed', error: kind, ...walked }
    : { outcome: 'proving', error: kind, ...walked }
}

function legacyProofErrorKind(error: unknown): LegacyJournalRetirementEvent['error'] {
  if (!(error instanceof Error)) {
    return 'other'
  }
  if (
    error.name === 'AbortError' ||
    error.message === 'legacy proof was interrupted' ||
    // Quitting stops the conversion the proof waits on.
    error.message === 'journal maintenance stopped'
  ) {
    return 'interrupted'
  }
  if (error.message.includes('conversion')) {
    if (error.name === 'JournalConversionStorageError') {
      return 'storage'
    }
    return 'conversion'
  }
  return isSqliteStorageFailure(error) || isSqliteCorruption(error) ? 'storage' : 'other'
}
