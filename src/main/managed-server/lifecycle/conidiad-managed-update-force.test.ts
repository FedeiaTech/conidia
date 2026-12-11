import { describe, expect, it } from 'vitest'
import type { ConidiadTerminalCensus } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import { emptyConidiadActivationRecord } from '../activation/conidiad-activation-record'
import { CURRENT_CONIDIAD_DAEMON_PROTOCOL } from '../activation/conidiad-daemon-protocol-crossing'
import { planConidiadUpdate } from '../activation/conidiad-update-plan'
import { managedConidiadUpdateForce } from './conidiad-managed-update-decision'

// What a released conidiad answers when its daemon never started: no session or in-process count.
const OLDER_SERVER_UNCOUNTED: ConidiadTerminalCensus = {
  liveSessions: null,
  startedSinceActivation: null,
  daemonProtocolVersion: null,
  answered: true
}

function planWith(force: ReturnType<typeof managedConidiadUpdateForce>) {
  return planConidiadUpdate({
    record: { ...emptyConidiadActivationRecord(), active: 'v1' },
    candidateVersion: 'v2',
    census: OLDER_SERVER_UNCOUNTED,
    candidateDaemonProtocol: CURRENT_CONIDIAD_DAEMON_PROTOCOL,
    // The candidate proved no daemon alive: the only terminals left run inside conidiad.
    hostDaemonProtocols: [],
    force
  })
}

describe('managedConidiadUpdateForce', () => {
  it('keeps a bare force (CLI --force) deferring over an uncounted census', () => {
    const force = managedConidiadUpdateForce({ force: true })
    expect(force).toBe('live-terminals')
    expect(planWith(force)).toMatchObject({ action: 'defer', forceable: true })
  })

  it('lets a confirmed force (CLI --force --yes) pass once no daemon is alive', () => {
    const force = managedConidiadUpdateForce({ force: true, endInProcessTerminals: true })
    expect(force).toBe(true)
    expect(planWith(force)).toMatchObject({ action: 'proceed', preservesLiveDaemon: false })
  })

  it('ignores the confirmation without force', () => {
    expect(managedConidiadUpdateForce({ force: false, endInProcessTerminals: true })).toBe(false)
    expect(managedConidiadUpdateForce({ endInProcessTerminals: true })).toBeUndefined()
  })

  it('keeps the desktop Update anyway levels', () => {
    expect(
      managedConidiadUpdateForce({
        force: true,
        pastLiveTerminals: { incumbentVersion: 'v1', uncounted: true }
      })
    ).toBe(true)
    expect(managedConidiadUpdateForce({ pastLiveTerminals: { incumbentVersion: 'v1' } })).toBe(
      'live-terminals'
    )
  })
})
