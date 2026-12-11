// Preferred ports may belong to other runtimes; tunnel to the active slot's published bound port.
import {
  getRuntimeSshAccess,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { ServeReadiness } from '../../server/serve-readiness'
import { managedConidiadInstallDir } from './conidiad-managed-runtime-context'
import { resolveConidiadRemoteContext } from '../install/conidiad-remote-context'
import {
  parseConidiadReadinessWaitOutput,
  readConidiadReadinessNowCommand
} from '../install/conidiad-remote-readiness-wait'
import {
  execConidiadRemote,
  type ConidiadRemoteExecTarget
} from '../install/conidiad-remote-runtime-control'
import type { ConidiadHostTarget, ConidiadHostTransport } from '../install/conidiad-host-transport'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'

export type ConidiadTunnelPortInput = {
  environment: KnownRuntimeEnvironment
  target: SshTarget
  connection: ConidiadHostTransport
}

export function conidiadBoundPort(readiness: Pick<ServeReadiness, 'boundEndpoint'>): number | null {
  if (!readiness.boundEndpoint) {
    return null
  }
  try {
    const port = Number(new URL(readiness.boundEndpoint).port)
    return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null
  } catch {
    return null
  }
}

async function readManagedConidiadSlotReadiness(
  target: ConidiadRemoteExecTarget & { remoteInstallDir: string }
): Promise<ServeReadiness | null> {
  const parsed = parseConidiadReadinessWaitOutput(
    target.host,
    await execConidiadRemote(
      target,
      readConidiadReadinessNowCommand(target.host, target.remoteInstallDir)
    )
  )
  return parsed.state === 'ready' ? parsed.readiness : null
}

export async function readActiveManagedConidiadReadiness(input: {
  target: ConidiadHostTarget
  connection: ConidiadHostTransport
}): Promise<ServeReadiness | null> {
  const context = await resolveConidiadRemoteContext(input.target, input.connection)
  const active = context.activationRecord.active
  if (!active) {
    return null
  }
  return readManagedConidiadSlotReadiness({
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    remoteInstallDir: managedConidiadInstallDir(context, active)
  })
}

async function readActiveSlotBoundPort(input: ConidiadTunnelPortInput): Promise<number | null> {
  if (!input.environment.conidiadDeployment) {
    return null
  }
  const readiness = await readActiveManagedConidiadReadiness(input)
  return readiness ? conidiadBoundPort(readiness) : null
}

export async function resolveManagedConidiadTunnelPort(input: ConidiadTunnelPortInput): Promise<number> {
  const access = getRuntimeSshAccess(input.environment)
  if (!access) {
    throw new Error('Managed conidiad environment is missing its SSH tunnel dependency.')
  }
  try {
    return (await readActiveSlotBoundPort(input)) ?? access.remotePort
  } catch (error) {
    // Post-forward identity validation still detects a wrong server when falling back.
    console.warn(
      '[ssh] Could not read the managed Conidia server port; trying the preferred one:',
      error
    )
    return access.remotePort
  }
}

/** Missing or unreadable published ports never justify moving an existing tunnel. */
export async function readManagedConidiadPublishedPort(
  input: ConidiadTunnelPortInput
): Promise<number | null> {
  try {
    return await readActiveSlotBoundPort(input)
  } catch {
    return null
  }
}

/** The server key the active slot offers to new pairings; null when unpublished or unreadable. */
export async function readManagedConidiadPublishedKey(
  input: ConidiadTunnelPortInput
): Promise<string | null> {
  if (!input.environment.conidiadDeployment) {
    return null
  }
  try {
    const readiness = await readActiveManagedConidiadReadiness(input)
    return readiness?.pairing.available
      ? (parsePairingCode(readiness.pairing.url)?.publicKeyB64 ?? null)
      : null
  } catch {
    return null
  }
}
