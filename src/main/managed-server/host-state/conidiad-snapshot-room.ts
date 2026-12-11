/** Check snapshot room before stopping a serving incumbent. */
import { conidiadRemoteBaseDir } from '../install/conidiad-remote-windows-node'
import { execConidiadRemoteOr } from '../install/conidiad-remote-runtime-control'
import {
  CONIDIAD_STATE_SNAPSHOT_DIR,
  type ConidiadActivationRecord
} from '../activation/conidiad-activation-record'
import {
  conidiadSnapshotShortfallKb,
  conidiadSnapshotShortfallMessage,
  conidiadSnapshotSpaceCommand,
  parseConidiadSnapshotSpace
} from './conidiad-state-snapshot-space'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import type { ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'

export const CONIDIAD_SNAPSHOT_SPACE_INSUFFICIENT_CODE = 'conidiad_snapshot_space_insufficient'

export function conidiadSnapshotsRoot(
  options: Pick<ConidiadSlotOptions, 'host' | 'remoteHome'>
): string {
  return joinRemotePath(
    options.host,
    conidiadRemoteBaseDir(options.host, options.remoteHome),
    CONIDIAD_STATE_SNAPSHOT_DIR
  )
}

/** Unknown room proceeds to authoritative capture; return a refusal only for proven insufficient space. */
export async function conidiadSnapshotRoomRefusal(
  options: ConidiadSlotOptions,
  record: ConidiadActivationRecord,
  fullVersion: string
): Promise<string | null> {
  const baseDir = conidiadRemoteBaseDir(options.host, options.remoteHome)
  const command = conidiadSnapshotSpaceCommand(
    options.host,
    options.userDataDir,
    conidiadSnapshotsRoot(options),
    baseDir,
    record.snapshot ? [record.snapshot.dirName] : []
  )
  if (!command) {
    return null
  }
  const space = parseConidiadSnapshotSpace(await measureRoom(options, command))
  const shortfall = conidiadSnapshotShortfallKb(space)
  return space && shortfall !== null
    ? conidiadSnapshotShortfallMessage(space, shortfall, {
        userDataDir: options.userDataDir,
        baseDir,
        fullVersion,
        active: record.active
      })
    : null
}

async function measureRoom(options: ConidiadSlotOptions, command: string): Promise<string> {
  try {
    return await execConidiadRemoteOr(options, command)
  } catch (error) {
    // Unconfirmed read-only cleanup leaves room unknown; capture decides, unless caller cancelled.
    if (isUnconfirmedSshCommandTermination(error) && !options.signal?.aborted) {
      return ''
    }
    throw error
  }
}
