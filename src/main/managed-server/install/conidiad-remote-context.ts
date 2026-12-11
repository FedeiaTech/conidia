import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'
import { readConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import { resolveConidiadRuntimeTarget } from '../lifecycle/conidiad-runtime-target'
import { LINUX_LIBC_FIRST_PROBE } from '../../node-runtime/linux-libc-probe'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { prepareWindowsConidiadHost } from '../host-state/conidiad-windows-host-preparation'
import {
  isWslConidiadHostTarget,
  type ConidiadHostTarget,
  type ConidiadHostTransport
} from './conidiad-host-transport'
import {
  decideConidiadMachineHome,
  conidiadMachineDataRoot,
  conidiadMachineHomeDir,
  conidiadMachineHomeProbeCommand,
  conidiadMachineOwnershipUnresolvedMessage,
  parseConidiadMachineHomeProbe
} from '../host-state/conidiad-machine-home'
import {
  conidiadMachineClaimCommand,
  readConidiadMachineClaimAnswer
} from '../host-state/conidiad-machine-claim-command'
import { execConidiadRemote, type ConidiadRemoteExecTarget } from './conidiad-remote-runtime-control'
import { readRemoteHomeCommand } from '../../ssh/remote-exec/ssh-remote-commands'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  normalizeRemoteHome,
  validateRemoteHome,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { detectRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform-detection'
import { ConidiadHostUnsupportedError } from '../../conidiad/diagnostics/conidiad-host-unavailable'
import { rememberSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'

/** Default SSH generic retains compatibility with lifecycle consumers requiring SSH-only fields. */
export type ConidiadRemoteContext<Target extends ConidiadHostTarget = SshTarget> = {
  activationRecord: ConidiadActivationRecord
  /** Select a compatible runtime when host glibc is below the default pin's floor. */
  serverTarget: NodeRuntimeTarget
  connection: ConidiadHostTransport
  host: RemoteHostPlatform
  /** Login or machine-specific home for shared-home isolation; userDataDir must follow the same owner. */
  remoteHome: string
  target: Target
  userDataDir: string
}

export async function resolveConidiadRemoteContext<Target extends ConidiadHostTarget = SshTarget>(
  target: Target,
  connection: ConidiadHostTransport,
  signal?: AbortSignal,
  detectedHost?: RemoteHostPlatform,
  /**
   * Facts the caller already read on this host. `loginHome` serves only login-home placement;
   * `firstLibcProbeOutput` answers the libc probe's first command, whose fallbacks still run.
   */
  known: {
    loginHome?: string
    firstLibcProbeOutput?: string
    /** Replaces the plain activation record read; WSL reads its connect snapshot here. */
    readActivationRecord?: (
      target: ConidiadRemoteExecTarget & { remoteHome: string; userDataDir: string }
    ) => Promise<ConidiadActivationRecord>
  } = {}
): Promise<ConidiadRemoteContext<Target>> {
  const host = detectedHost ?? (await detectRemoteHostPlatform(connection, { signal }))
  if (!host) {
    throw new ConidiadHostUnsupportedError(
      isWslConidiadHostTarget(target)
        ? 'Conidia’s server doesn’t support this WSL distro’s platform. Use an x64 or arm64 Linux distro.'
        : 'Conidia’s server doesn’t support this SSH host’s platform.'
    )
  }
  const remote = { conn: connection, host, signal }
  const { conidiadHome: remoteHome, userDataDir } = await resolveConidiadMachineHome(
    remote,
    !isWslConidiadHostTarget(target),
    known.loginHome
  )
  let firstLibcProbeOutput = known.firstLibcProbeOutput
  const serverTarget = await resolveConidiadRuntimeTarget({
    conn: connection,
    host,
    signal,
    ...(firstLibcProbeOutput === undefined
      ? {}
      : {
          exec: async (command: string) => {
            if (command === LINUX_LIBC_FIRST_PROBE && firstLibcProbeOutput !== undefined) {
              const output = firstLibcProbeOutput
              firstLibcProbeOutput = undefined
              return output
            }
            // The fallbacks run exactly as the default exec would.
            return execCommand(connection, command, { signal })
          }
        })
  })
  if (!isWslConidiadHostTarget(target)) {
    rememberSshHostPlatform(target.id, host, serverTarget)
  }
  if (isWindowsRemoteHost(host)) {
    // Prepare pinned Node before even reading activation state on Windows.
    await prepareWindowsConidiadHost({
      conn: connection,
      host,
      remoteHome,
      serverTarget,
      signal
    })
  }
  const activationRecord = await (known.readActivationRecord ?? readConidiadActivationRecord)({
    ...remote,
    remoteHome,
    userDataDir
  })
  return {
    activationRecord,
    serverTarget,
    connection,
    host,
    remoteHome,
    target,
    userDataDir
  }
}

/** Resolve per-machine state for shared POSIX homes; Windows and WSL retain login-home placement. */
export async function resolveConidiadMachineHome(
  remote: ConidiadRemoteExecTarget,
  keyByMachine: boolean,
  knownLoginHome?: string
): Promise<{ loginHome: string; conidiadHome: string; userDataDir: string }> {
  const { host } = remote
  if (!keyByMachine || isWindowsRemoteHost(host)) {
    const loginHome = normalizeRemoteHome(
      knownLoginHome ?? (await execConidiadRemote(remote, readRemoteHomeCommand(host))),
      host
    )
    if (!validateRemoteHome(loginHome, host)) {
      throw new Error(`Remote home is not a valid path: ${loginHome.slice(0, 100)}`)
    }
    return {
      loginHome,
      conidiadHome: loginHome,
      userDataDir: joinRemotePath(host, loginHome, '.conidia')
    }
  }
  const probe = parseConidiadMachineHomeProbe(
    await execConidiadRemote(remote, conidiadMachineHomeProbeCommand(host)),
    host
  )
  const { loginHome } = probe
  let decision = decideConidiadMachineHome(probe, host)
  if (decision.kind === 'unresolved') {
    throw new Error(
      conidiadMachineOwnershipUnresolvedMessage(
        decision.machineKey,
        probe.identity?.hostname ?? null,
        decision.cause
      )
    )
  }
  if (decision.kind === 'claim') {
    const won = readConidiadMachineClaimAnswer(
      await execConidiadRemote(remote, conidiadMachineClaimCommand(host, loginHome, decision.machineKey))
    )
    if (won.state !== 'present') {
      throw new Error(won.message)
    }
    decision =
      won.machineKey === decision.machineKey
        ? { kind: 'login-home' }
        : { kind: 'machine-home', machineKey: decision.machineKey }
  }
  if (decision.kind === 'login-home') {
    return {
      loginHome,
      conidiadHome: loginHome,
      userDataDir: joinRemotePath(host, loginHome, '.conidia')
    }
  }
  const conidiadHome = conidiadMachineHomeDir(host, loginHome, decision.machineKey)
  await execConidiadRemote(remote, `umask 077; mkdir -p ${quotePosixShell(conidiadHome)}`)
  return {
    loginHome,
    conidiadHome,
    userDataDir: conidiadMachineDataRoot(host, loginHome, decision.machineKey)
  }
}
