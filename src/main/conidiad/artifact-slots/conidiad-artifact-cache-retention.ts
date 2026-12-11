// Bound persistent artifact caches while retaining materialized, live-server and daemon slots.
// Unknown machine/boot ownership must preserve slots too.
import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { nodeRuntimeAsset } from '../../../shared/node-runtime/node-runtime-pin'
import { CONIDIAD_LOCK_FILE_NAME } from '../instance-lock/conidiad-instance-lock'
import { readConidiadInstanceLockRecord } from '../instance-lock/conidiad-instance-lock-record'
import { conidiadPeerPidIsJudgeableHere } from '../instance-lock/conidiad-lock-holder-locality'
import { materializedConidiadArtifactVersions } from './conidiad-artifact-materializer'
import { conidiadArtifactSlotVersion } from './conidiad-artifact-slot-name'
import { isProcessAlive } from '../../daemon/endpoint/identity/daemon-process-inspection'
import {
  defaultConidiadSlotPeerJudge,
  liveDaemonConidiadSlots,
  type ConidiadSlotPeerJudge
} from './conidiad-daemon-slot-pins'

/** In-use slot plus two others, or the newest three when none is in use. */
const CONIDIAD_ARTIFACT_CACHE_KEEP = 3

type ConidiadArtifactCachePruneOptions = {
  keep?: number
  inUseVersions?: ReadonlySet<string>
}

/** Evict old version slots per target, keeping the in-use version and the newest others.
 *  Only names that parse as slots are candidates: `runtimes/` and staging dirs are never evicted. */
export async function pruneConidiadArtifactCache(
  cacheRoot: string,
  options: ConidiadArtifactCachePruneOptions = {}
): Promise<string[]> {
  const keep = options.keep ?? CONIDIAD_ARTIFACT_CACHE_KEEP
  const inUse = options.inUseVersions ?? new Set<string>()
  const removed: string[] = []
  for (const target of await listNames(cacheRoot)) {
    // Only target directories hold slots; `node/` is the runtime archive cache.
    if (!nodeRuntimeAsset(target)) {
      continue
    }
    const targetRoot = join(cacheRoot, target)
    const slots = await Promise.all(
      (await listNames(targetRoot)).flatMap((name) => {
        const version = conidiadArtifactSlotVersion(name)
        return version
          ? [mtimeOf(join(targetRoot, name)).then((mtimeMs) => ({ name, version, mtimeMs }))]
          : []
      })
    )
    const present = slots.filter(
      (slot): slot is { name: string; version: string; mtimeMs: number } => slot.mtimeMs !== null
    )
    // The in-use version consumes one keep slot; otherwise retain the newest keep versions.
    const othersToKeep = present.some((slot) => inUse.has(slot.version)) ? keep - 1 : keep
    const others = present
      .filter((slot) => !inUse.has(slot.version))
      .sort((left, right) => right.mtimeMs - left.mtimeMs)
    for (const [index, slot] of others.entries()) {
      if (index < othersToKeep) {
        continue
      }
      const path = join(targetRoot, slot.name)
      try {
        await rm(path, { recursive: true, force: true })
        removed.push(path)
      } catch (error) {
        console.warn(`[conidiad-artifacts] could not evict ${path}:`, error)
      }
    }
  }
  return removed
}

export function pruneDesktopConidiadArtifactCache(
  userDataPath: string,
  alsoInUse: readonly string[] = []
): Promise<string[]> {
  const cacheRoot = join(userDataPath, 'conidiad-artifacts')
  const judge = defaultConidiadSlotPeerJudge()
  const daemonSlots = liveDaemonConidiadSlots(userDataPath, cacheRoot, isProcessAlive, judge)
  if (!daemonSlots) {
    // An unreadable daemon record could name any slot; evicting nothing is the safe answer.
    return Promise.resolve([])
  }
  const live = liveLocalConidiadServeVersion(userDataPath, isProcessAlive, judge)
  return pruneConidiadArtifactCache(cacheRoot, {
    inUseVersions: new Set([
      ...materializedConidiadArtifactVersions(),
      ...(live ? [live] : []),
      ...daemonSlots.flatMap((slot) => conidiadArtifactSlotVersion(slot) ?? []),
      ...alsoInUse
    ])
  })
}

/** Keep slots used by local servers, including unverifiable ownership from other machines/boots. */
export function liveLocalConidiadServeVersion(
  userDataPath: string,
  isAlive: (pid: number) => boolean = isProcessAlive,
  judge: ConidiadSlotPeerJudge = defaultConidiadSlotPeerJudge()
): string | null {
  const record = readConidiadInstanceLockRecord(join(userDataPath, CONIDIAD_LOCK_FILE_NAME))
  if (!record || record.role === 'desktop') {
    return null
  }
  const judgeable = conidiadPeerPidIsJudgeableHere(record, judge.self, () =>
    judge.dataRootIsOnLocalDisk(userDataPath)
  )
  return !judgeable || isAlive(record.pid) ? record.version : null
}

async function listNames(directory: string): Promise<string[]> {
  try {
    return await readdir(directory)
  } catch {
    return []
  }
}

async function mtimeOf(path: string): Promise<number | null> {
  try {
    const info = await stat(path)
    return info.isDirectory() ? info.mtimeMs : null
  } catch {
    return null
  }
}
