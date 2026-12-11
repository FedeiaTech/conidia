import process from 'node:process'
import { profileStateAccessMachineIdentity } from '../../persistence/profile-state/access/profile-state-access-identity'
import { readConidiadProcessIncarnation } from './conidiad-process-start-time'
import { ConidiadInstanceLockError } from './conidiad-data-root-privacy'
import { conidiadCloneMachineHint, conidiadPeerIsLiveCloneMachine } from './conidiad-lock-clone-machine'
import {
  conidiadStaleLockReclaimCommand,
  type ConidiadReclaimHintRuntime
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stale-lock-reclaim'

/** Match machine identity, then legacy boot identity; identity-less records require local-only storage. */
export function conidiadLockHolderLocality(
  holder: ConidiadPeerMachine,
  self: ConidiadPeerMachine,
  dataRootIsOnLocalDisk: () => boolean,
  platform: NodeJS.Platform = process.platform
): 'local' | 'foreign' | 'unknown' {
  if (holder.machineIdentity && self.machineIdentity) {
    if (holder.machineIdentity !== self.machineIdentity) {
      return 'foreign'
    }
    return conidiadPeerIsLiveCloneMachine(holder, self, dataRootIsOnLocalDisk, platform)
      ? 'unknown'
      : 'local'
  }
  if (holder.bootId && holder.bootId === self.bootId) {
    return 'local'
  }
  return dataRootIsOnLocalDisk() ? 'local' : 'unknown'
}

export type ConidiadPeerMachine = {
  machineIdentity?: string
  bootId?: string
  /** Latest of the record's own timestamp and its heartbeat mtime. */
  writtenAtMs?: number
  bootStartedAtMs?: number
  nowMs?: number
}

export function currentConidiadPeerMachine(): ConidiadPeerMachine {
  const machineIdentity = profileStateAccessMachineIdentity()
  const bootId = readConidiadProcessIncarnation(process.pid)?.bootId
  return { ...(machineIdentity ? { machineIdentity } : {}), ...(bootId ? { bootId } : {}) }
}

/** PIDs require a provable machine and boot match; unknown peers are never assumed exited. */
export function conidiadPeerPidIsJudgeableHere(
  peer: ConidiadPeerMachine,
  self: ConidiadPeerMachine,
  dataRootIsOnLocalDisk: () => boolean
): boolean {
  if (peer.bootId && self.bootId && peer.bootId !== self.bootId) {
    return false
  }
  return conidiadLockHolderLocality(peer, self, dataRootIsOnLocalDisk) === 'local'
}

export function conidiadLockHolderUnverifiableError(lock: {
  holder: string
  foreign: boolean
  /** The holder runs on another machine that reports this machine-id. */
  cloneMachine?: { role: 'conidiad' | 'desktop' }
  dataRoot: string
  lockPath: string
  /** Managed hosts may lack launchers on PATH, so name this runtime/entry in reclaim hints. */
  hintRuntime: ConidiadReclaimHintRuntime | null
}): ConidiadInstanceLockError {
  const command = conidiadStaleLockReclaimCommand(lock.dataRoot, lock.hintRuntime)
  const reclaim =
    process.platform === 'linux'
      ? `run \`${command}\` on the machine it ran on to check and clear it, or `
      : ''
  const cloneHint = lock.cloneMachine ? ` ${conidiadCloneMachineHint(lock.cloneMachine.role)}` : ''
  return new ConidiadInstanceLockError(
    'conidiad_instance_lock_holder_unverifiable',
    `${lock.holder} holds the data root ${lock.dataRoot}${lock.foreign || lock.cloneMachine ? ' from another machine' : ''}. ` +
      'Conidia cannot check from here whether it is still running, because this data root may be ' +
      `shared with other machines. Stop it there. If it is not running anywhere, ${reclaim}` +
      `delete ${lock.lockPath} once you are sure.${cloneHint}`
  )
}
