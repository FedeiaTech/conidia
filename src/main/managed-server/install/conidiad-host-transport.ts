import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { WslConidiadHostTarget } from '../../wsl/conidiad/wsl-conidiad-host-target'
import type { RemoteInstallTransport } from './remote-install-transport'
import type { ConidiadLaunchDetach } from './conidiad-remote-launch'

/** Host target for in-place local Linux conidiad management without SSH or WSL. */
export type LocalConidiadHostTarget = {
  readonly kind: 'local'
  readonly id: string
  readonly label: string
}

/** Only id/label have the same meaning across host kinds. */
export type ConidiadHostTarget = SshTarget | WslConidiadHostTarget | LocalConidiadHostTarget

export function isWslConidiadHostTarget(target: ConidiadHostTarget): target is WslConidiadHostTarget {
  return 'kind' in target && target.kind === 'wsl'
}

export function isLocalConidiadHostTarget(target: ConidiadHostTarget): target is LocalConidiadHostTarget {
  return 'kind' in target && target.kind === 'local'
}

export type ConidiadHostTransport = RemoteInstallTransport & {
  readonly cleanupTransport?: ConidiadHostTransport
  getTarget(): ConidiadHostTarget
  /** Absent on SSH, which detaches with nohup. */
  readonly conidiadLaunchDetach?: ConidiadLaunchDetach
  /** Pass client-only host facts at launch; SSH adds none. */
  readonly conidiadLaunchEnv?: (
    launch: ConidiadLaunchEnvRequest
  ) => Promise<readonly ConidiadLaunchEnvEntry[]>
  /** The same host with `signal` also cancelling every command; its cleanup transport stays uncancelled. */
  readonly withOperationSignal?: (signal: AbortSignal) => ConidiadHostTransport
  /** POSIX transport whose every host command first runs the fence statement. */
  readonly withCommandFence?: (fence: string) => ConidiadHostTransport
}

/** The slot being launched; entries only its own build understands must check the version. */
export type ConidiadLaunchEnvRequest = { readonly fullVersion: string }

/** `keep-existing` applies the value only when the launching shell has none, so a user's own setting wins. */
export type ConidiadLaunchEnvEntry = readonly [name: string, value: string, mode?: 'keep-existing']
