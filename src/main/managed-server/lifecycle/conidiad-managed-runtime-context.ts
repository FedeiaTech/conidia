import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  isConidiadUncountedTerminalsDeferral,
  CONIDIAD_UPDATE_TERMINALS_RUNNING_CODE
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import {
  getConidiadSshDeployment,
  type KnownRuntimeEnvironment,
  type ConidiadSshDeploymentLink
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { getManagedConidiadFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-conidiad-ssh-owner'
import type { ServeReadiness } from '../../server/serve-readiness'
import { computeLocalConidiadBuildHash } from '../install/conidiad-local-build-hash'

import type { ConidiadHostTarget } from '../install/conidiad-host-transport'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'
import {
  admitConfirmedIncumbent,
  admitConidiadRecordForIntent,
  type ConidiadUpdateIntent
} from './conidiad-managed-update-decision'
import {
  type ConidiadTerminalCensus,
  UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import { probeActiveConidiadReadiness } from '../activation/conidiad-active-readiness'
import {
  resolveConidiadRemoteContext,
  type ConidiadRemoteContext
} from '../install/conidiad-remote-context'
import { CONIDIAD_INSTALL_MODEL } from '../install/remote-install-model'
import { computeRemoteInstallDir } from '../install/remote-versioned-install'
import {
  getSshConnectionManager,
  getSshTargetRegistryStore
} from '../../ssh/targets/ssh-target-registry'

const CONIDIAD_BIND_HOST = '127.0.0.1'

// Pinned slots must fail on absent markers rather than silently use host Node.
const MANAGED_CONIDIAD_LEGACY_NODE_PATH = ''

export function requireManagedConidiadInfrastructure() {
  const targetStore = requireManagedConidiadTargetStore()
  const connectionManager = getSshConnectionManager()
  if (!connectionManager) {
    throw new Error(
      'SSH is unavailable on this client; this host’s Conidia server is unverifiable.'
    )
  }
  return { connectionManager, targetStore, claims: targetStore.getConidiadRuntimeClaims() }
}

export function requireManagedConidiadTargetStore() {
  const targetStore = getSshTargetRegistryStore()
  if (!targetStore) {
    throw new Error('SSH target state is unavailable; this host’s Conidia server is unverifiable.')
  }
  return targetStore
}

export const WSL_HOST_SERVER_ACTION_MESSAGE =
  'Conidia runs this server in a WSL distro for you. To stop it, remove the WSL host in Conidia; to remove the host without contacting its distro, run `conidia environment forget --environment <name> --yes`.'

export async function requireManagedConidiadEnvironment(
  userDataPath: string,
  selector: string
): Promise<{ environment: KnownRuntimeEnvironment; deployment: ConidiadSshDeploymentLink }> {
  const environment = await resolveEnvironment(userDataPath, selector)
  const deployment = getConidiadSshDeployment(environment)
  // a WSL host's server is stopped by removing the host, not by these SSH actions.
  if (environment.conidiadDeployment?.kind === 'wsl') {
    throw new Error(WSL_HOST_SERVER_ACTION_MESSAGE)
  }
  if (!deployment || environment.connectionDependency !== 'ssh-tunnel') {
    throw new Error('This server is not managed through an conidiad SSH deployment.')
  }
  return { environment, deployment }
}

export async function resolveLinkedConidiadContext(
  environment: KnownRuntimeEnvironment,
  deployment: ConidiadSshDeploymentLink,
  signal?: AbortSignal
): Promise<ConidiadRemoteContext> {
  const { connectionManager, targetStore } = requireManagedConidiadInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  if (
    !target ||
    target.generation !== deployment.sshTargetGeneration ||
    getManagedConidiadFenceEnvironmentId(target) !== environment.id
  ) {
    throw new Error('The SSH registration for this host’s Conidia server is no longer valid.')
  }
  const connection = await connectionManager.connect(target)
  return resolveConidiadRemoteContext(target, connection, signal)
}

export function managedConidiadSlot(
  context: ConidiadRemoteContext<ConidiadHostTarget>,
  port: number,
  signal?: AbortSignal
) {
  return {
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    nodePath: MANAGED_CONIDIAD_LEGACY_NODE_PATH,
    userDataDir: context.userDataDir,
    bindHost: CONIDIAD_BIND_HOST,
    port,
    signal
  }
}

export function managedConidiadInstallDir(
  context: ConidiadRemoteContext<ConidiadHostTarget>,
  version: string
): string {
  return computeRemoteInstallDir(
    CONIDIAD_INSTALL_MODEL,
    context.remoteHome,
    version,
    context.host.pathFlavor
  )
}

/** Accept readiness only from the build this client holds. */
export function probeManagedConidiadReadiness(
  context: ConidiadRemoteContext<ConidiadHostTarget>,
  localConidiadDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<ServeReadiness> {
  return probeActiveConidiadReadiness(
    {
      conn: context.connection,
      host: context.host,
      remoteInstallDir: managedConidiadInstallDir(context, fullVersion),
      signal
    },
    { buildHash: computeLocalConidiadBuildHash(localConidiadDir), fullVersion }
  )
}

export function managedConidiadDeployPolicy(
  context: Pick<ConidiadRemoteContext<ConidiadHostTarget>, 'activationRecord'>,
  appVersion: string,
  intent: ConidiadUpdateIntent,
  /** Update anyway's confirmed incumbent: a build activated since then is refused. */
  confirmed?: { incumbentVersion: string | null }
): {
  census: ConidiadTerminalCensus
  recountCensus: () => Promise<ConidiadTerminalCensus>
  releaseIncumbentAdmission: () => Promise<void>
  censusRecord: ConidiadActivationRecord
  admitRecord: (record: ConidiadActivationRecord, candidateVersion: string) => string | null
} {
  // Only the active daemon can count sessions; guessing zero risks restarting live terminals.
  const census: ConidiadTerminalCensus = context.activationRecord.active
    ? UNVERIFIABLE_CONIDIAD_TERMINAL_CENSUS
    : { liveSessions: 0, startedSinceActivation: 0, daemonProtocolVersion: null }
  return {
    census,
    recountCensus: async () => census,
    releaseIncumbentAdmission: async () => {},
    censusRecord: context.activationRecord,
    // Only the fenced read can reject newer migrated state or rolled-back builds on this unlinked path.
    admitRecord: confirmed
      ? admitConfirmedIncumbent(
          admitConidiadRecordForIntent(intent, appVersion),
          confirmed.incumbentVersion
        )
      : admitConidiadRecordForIntent(intent, appVersion)
  }
}

// Force can override live terminal counts, and an answered uncounted census once the planner proves no daemon is running.
export function isForceableConidiadDeferral(deferral: { code: string; forceable?: true }): boolean {
  return (
    deferral.code === CONIDIAD_UPDATE_TERMINALS_RUNNING_CODE ||
    (deferral.forceable === true && isConidiadUncountedTerminalsDeferral(deferral.code))
  )
}
