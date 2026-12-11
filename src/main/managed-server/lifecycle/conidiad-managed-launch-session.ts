import type { ConidiadManagedRestartResult } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import {
  conidiadLaunchSshSessionProbeCommand,
  parseConidiadLaunchSshSession,
  recordsConidiadLaunchSshSession,
  type ConidiadLaunchSshSession
} from '../install/conidiad-launch-ssh-session'
import { withManagedConidiadLifecycle } from './conidiad-managed-lifecycle'
import {
  managedConidiadInstallDir,
  managedConidiadSlot,
  requireManagedConidiadEnvironment,
  requireManagedConidiadInfrastructure,
  resolveLinkedConidiadContext
} from './conidiad-managed-runtime-context'
import { resolveConidiadRemoteContext } from '../install/conidiad-remote-context'

import { rebuildConidiadManagedTunnel } from './conidiad-managed-tunnel'
import { wakeStoppedManagedConidiad } from './conidiad-managed-wake'
import { conidiadSlotDir } from '../activation/conidiad-recovery-slot'
import { execConidiadRemote } from '../install/conidiad-remote-runtime-control'
import { collectManagedTerminalCensus } from './conidiad-terminal-census-client'
import { updateTerminalCounts } from '../activation/conidiad-fenced-stop'
import { stopIdleConidiadForRestart } from './conidiad-idle-restart-stop'

export async function readManagedConidiadLaunchSshSession(
  userDataPath: string,
  environmentId: string
): Promise<ConidiadLaunchSshSession> {
  const { deployment } = await requireManagedConidiadEnvironment(userDataPath, environmentId)
  const { connectionManager, targetStore } = requireManagedConidiadInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  // Background checks must not reconnect hosts the user left.
  const connection =
    target && connectionManager.getState(target.id)?.status === 'connected'
      ? (connectionManager.getConnection(target.id) ?? null)
      : null
  if (!target || !connection) {
    return 'unverifiable'
  }
  const context = await resolveConidiadRemoteContext(target, connection)
  if (!recordsConidiadLaunchSshSession(context.host)) {
    return 'not-applicable'
  }
  const active = context.activationRecord.active
  if (!active) {
    return 'not-recorded'
  }
  return parseConidiadLaunchSshSession(
    await execConidiadRemote(
      { conn: context.connection, host: context.host },
      conidiadLaunchSshSessionProbeCommand(
        context.host,
        managedConidiadInstallDir(context, active),
        context.userDataDir
      )
    )
  )
}

/** Restart only without terminals: surviving daemons retain the old SSH-session attribution. */
export async function restartManagedConidiadEnvironment(
  userDataPath: string,
  selector: string
): Promise<ConidiadManagedRestartResult> {
  return await withManagedConidiadLifecycle(
    userDataPath,
    selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedConidiadContext(environment, deployment)
      if (!context.activationRecord.active) {
        return { outcome: 'not-restarted', reason: 'This host has no activated Conidia server.' }
      }
      const counts = updateTerminalCounts((options) =>
        collectManagedTerminalCensus(
          userDataPath,
          environment,
          context.activationRecord,
          undefined,
          options
        )
      )
      // Reject live terminals before waiting for the host lock.
      const census = await counts.countFirst()
      if (census.liveSessions !== 0) {
        return { outcome: 'terminals-running', liveSessions: census.liveSessions }
      }
      const slot = managedConidiadSlot(context, deployment.remotePort)
      const stopped = await stopIdleConidiadForRestart(slot, counts)
      if (stopped.state === 'terminals-running') {
        return { outcome: 'terminals-running', liveSessions: stopped.liveSessions }
      }
      if (stopped.state === 'kept') {
        return { outcome: 'not-restarted', reason: stopped.reason }
      }
      // Wake even when daemon retirement failed: the stopped server cannot serve clients.
      const wake = await wakeStoppedManagedConidiad(slot)
      if (wake.outcome !== 'started' && wake.outcome !== 'serving') {
        return {
          outcome: 'not-restarted',
          reason:
            wake.outcome === 'recovery-refused'
              ? wake.reason
              : `This host’s Conidia server stopped but did not start again (${wake.outcome}); reconnect to start it.`
        }
      }
      // Restart may bind a different port than the existing forward.
      await rebuildConidiadManagedTunnel(userDataPath, environment.id)
      const dir = conidiadSlotDir(slot, stopped.version)
      if (stopped.state === 'daemon-kept') {
        // A retained daemon keeps old attribution, so preserve the warning.
        return { outcome: 'not-restarted', reason: stopped.reason }
      }
      const session = parseConidiadLaunchSshSession(
        await execConidiadRemote(
          slot,
          conidiadLaunchSshSessionProbeCommand(slot.host, dir, slot.userDataDir)
        )
      )
      if (session === 'exited') {
        return {
          outcome: 'not-restarted',
          reason:
            'This host’s Conidia server restarted, but its terminals still belong to an SSH session ' +
            'that has ended: its terminal daemon was still running, or this connection opens a ' +
            'new SSH session for each command. Turn on SSH connection reuse for this host if ' +
            'it is off, then restart again.'
        }
      }
      return { outcome: 'restarted', environmentId: environment.id }
    }
  )
}
