import { uptime } from 'node:os'
import type { ConidiadUnexpectedExit } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-unexpected-exit'
import type { ConidiadLockRecord } from '../instance-lock/conidiad-instance-lock-record'

/** A reclaimed conidiad lock from this boot means that run died; without boot evidence a reboot cannot be ruled out. */
export function reclaimedUnexpectedExit(
  holder: ConidiadLockRecord,
  self: Pick<ConidiadLockRecord, 'bootId'>,
  // Linux reads the kernel boot time; elsewhere the OS uptime gives it.
  bootStartedAtMs: number = Date.now() - uptime() * 1000
): ConidiadUnexpectedExit | null {
  const sameBoot =
    holder.bootId && self.bootId
      ? holder.bootId === self.bootId
      : Date.parse(holder.acquiredAt) >= bootStartedAtMs
  return holder.role !== 'desktop' && sameBoot
    ? { pid: holder.pid, version: holder.version, acquiredAt: holder.acquiredAt }
    : null
}

let previousUnexpectedExit: ConidiadUnexpectedExit | null = null
let runFailed = false

/** A fatal stop keeps the instance lock, so the next start reports this run as unexpected. */
export function markConidiadRunFailed(): void {
  runFailed = true
}

export function conidiadRunFailed(): boolean {
  return runFailed
}

/** Set once from the startup lock acquisition, before readiness publishes health. */
export function recordConidiadPreviousUnexpectedExit(exit: ConidiadUnexpectedExit | null): void {
  previousUnexpectedExit = exit
}

export function conidiadPreviousUnexpectedExit(): ConidiadUnexpectedExit | null {
  return previousUnexpectedExit
}
