import { homedir } from 'node:os'
import { classifyDaemonPtyCwd } from '../../../shared/terminal/daemon/daemon-cwd-class'
import { enumerateDirectoryOnce } from './directory-enumeration-probe'
import type { DaemonEndpointIdentity } from '../protocol/daemon-hello-protocol'
import {
  clearDaemonFolderAccessMismatch,
  recordDaemonFolderAccessMismatch
} from './daemon-folder-access-mismatch'

/** Confirm daemon denial with one app-side directory read. */
async function hasDaemonPtyCwdDenialDiverged(
  cwd: string,
  cwdReadableByDaemon: boolean | undefined
): Promise<boolean> {
  try {
    if (process.platform !== 'darwin' || cwdReadableByDaemon !== false) {
      return false
    }
    return (await enumerateDirectoryOnce(cwd)) === 'ok'
  } catch {
    return false
  }
}

type PendingDenial = { reallowed: boolean }

// A denial's app-side read can finish after the same helper read that folder class again; only
// denials still being read are kept, so this stays bounded.
const pendingDenials = new Map<string, Set<PendingDenial>>()

function trackPendingDenial(key: string): { denial: PendingDenial; settle: () => void } {
  const denial: PendingDenial = { reallowed: false }
  const pending = pendingDenials.get(key) ?? new Set<PendingDenial>()
  pendingDenials.set(key, pending.add(denial))
  return {
    denial,
    settle: () => {
      pending.delete(denial)
      if (pending.size === 0 && pendingDenials.get(key) === pending) {
        pendingDenials.delete(key)
      }
    }
  }
}

/** Do not await: the app-side directory read can wait indefinitely on a macOS permission prompt. */
export async function reportDaemonPtyCwdVerdict(args: {
  cwd: string | undefined
  cwdReadableByDaemon: boolean | undefined
  daemonIdentity: DaemonEndpointIdentity | null
}): Promise<void> {
  try {
    const { cwd } = args
    if (!cwd) {
      return
    }
    const cwdClass = classifyDaemonPtyCwd(cwd, homedir())
    const helperClass = `${args.daemonIdentity?.pid}:${args.daemonIdentity?.launchNonce}:${cwdClass}`
    if (args.cwdReadableByDaemon === true) {
      for (const denial of pendingDenials.get(helperClass) ?? []) {
        denial.reallowed = true
      }
      clearDaemonFolderAccessMismatch(args.daemonIdentity, cwd)
      return
    }
    const { denial, settle } = trackPendingDenial(helperClass)
    let diverged = false
    try {
      diverged = await hasDaemonPtyCwdDenialDiverged(cwd, args.cwdReadableByDaemon)
    } finally {
      settle()
    }
    if (!diverged || denial.reallowed) {
      return
    }
    recordDaemonFolderAccessMismatch(args.daemonIdentity, cwd)
  } catch {
    // Best-effort evidence; a spawn must not fail because the notice could not be recorded.
  }
}
