// Holding the lock means re-proving it on every heartbeat, not only at acquisition.
import { dirname, relative, isAbsolute } from 'node:path'
import { statSync, unlinkSync, utimesSync } from 'node:fs'
import { startConidiadLockHeartbeat } from './conidiad-lock-clone-machine'
import { readBoundedLockFile } from './conidiad-instance-lock-reclaim'
import {
  describeLockHolder,
  parseConidiadInstanceLockRecord,
  type ConidiadLockRecord
} from './conidiad-instance-lock-record'
import type { ConidiadUnexpectedExit } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-unexpected-exit'

export type ConidiadInstanceLock = {
  readonly path: string
  readonly record: ConidiadLockRecord
  readonly previousUnexpectedExit: ConidiadUnexpectedExit | null
  /** `keepUnexpectedExit` puts back the crashed run's record this lock reclaimed, so the next
   * start still reports that run; for one-shot tools that must not consume the notice. */
  release(options?: { keepUnexpectedExit?: boolean }): void
}

const ownedProfileLocks = new Map<string, ConidiadLockRecord>()

export function ownsConidiadProfileDirectory(directory: string): boolean {
  for (const [path, record] of ownedProfileLocks) {
    const child = relative(dirname(path), directory)
    if (child.startsWith('..') || isAbsolute(child)) {
      continue
    }
    const current = parseConidiadInstanceLockRecord(readBoundedLockFile(path) ?? '')
    if (current?.nonce === record.nonce && current.pid === process.pid) {
      return true
    }
  }
  return false
}

type ConidiadLockBeat = 'held' | 'lost' | 'unproven'

function lockIsAbsent(lockPath: string): boolean {
  try {
    return !statSync(lockPath, { throwIfNoEntry: false })
  } catch {
    // Unstattable (e.g. a Windows delete-pending file) proves nothing; the next beat retries.
    return false
  }
}

/** Re-assert ownership: a removed lock lets the next starter in, so re-publish it or yield to its new holder. */
function beatConidiadInstanceLock(
  lockPath: string,
  record: ConidiadLockRecord,
  publish: () => boolean
): ConidiadLockBeat {
  let current = readBoundedLockFile(lockPath)
  if (current === null && lockIsAbsent(lockPath)) {
    try {
      if (publish()) {
        console.warn(
          `[conidiad] The instance lock ${lockPath} was removed while conidiad ran; restored it.`
        )
        return 'held'
      }
    } catch (error) {
      console.warn('[conidiad] could not restore the removed instance lock:', error)
      return 'unproven'
    }
    // Another starter published between the read and the restore.
    current = readBoundedLockFile(lockPath)
  }
  const holder = parseConidiadInstanceLockRecord(current ?? '')
  if (!holder) {
    // Starters refuse unreadable records, and torn ones show up as a new holder by the next beat.
    console.warn(`[conidiad] could not read the instance lock ${lockPath} to confirm ownership`)
    return 'unproven'
  }
  if (holder.nonce !== record.nonce) {
    console.error(
      `[conidiad] ${describeLockHolder(holder)} (pid ${holder.pid}) took over the instance lock ` +
        `${lockPath}.`
    )
    return 'lost'
  }
  try {
    const now = new Date()
    utimesSync(lockPath, now, now)
  } catch (error) {
    // A stalled heartbeat lets a machine sharing this machine-id take the lock.
    console.warn('[conidiad] could not refresh the instance lock heartbeat:', error)
  }
  return 'held'
}

export function holdConidiadInstanceLock(
  lockPath: string,
  record: ConidiadLockRecord,
  publish: () => boolean,
  {
    previousUnexpectedExit,
    restoreReclaimedRecord,
    onExclusivityLost
  }: {
    previousUnexpectedExit: ConidiadUnexpectedExit | null
    /** Republishes the reclaimed record without overwriting a successor's lock. */
    restoreReclaimedRecord?: () => void
    onExclusivityLost: () => void
  }
): ConidiadInstanceLock {
  ownedProfileLocks.set(lockPath, record)
  let released = false
  const stopHeartbeat = startConidiadLockHeartbeat(() => {
    if (beatConidiadInstanceLock(lockPath, record, publish) === 'lost') {
      stopHeartbeat()
      onExclusivityLost()
    }
  })
  return {
    path: lockPath,
    record,
    previousUnexpectedExit,
    release: (options) => {
      if (released) {
        return
      }
      released = true
      if (ownedProfileLocks.get(lockPath)?.nonce === record.nonce) {
        ownedProfileLocks.delete(lockPath)
      }
      stopHeartbeat()
      // Re-read ownership before unlinking so a successor’s live runtime cannot be unlocked.
      const current = parseConidiadInstanceLockRecord(readBoundedLockFile(lockPath) ?? '')
      if (!current || current.nonce !== record.nonce) {
        return
      }
      try {
        unlinkSync(lockPath)
      } catch {
        // Dead-PID leftovers can be reclaimed on the next start.
      }
      if (options?.keepUnexpectedExit && previousUnexpectedExit) {
        restoreReclaimedRecord?.()
      }
    }
  }
}
