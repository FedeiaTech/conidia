import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConidiadTerminalCensus } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import type { ConidiadSlotOptions } from '../../managed-server/activation/conidiad-recovery-slot'
import type { ConidiadRemoteContext } from '../../managed-server/install/conidiad-remote-context'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { WslConidiadHostTarget } from './wsl-conidiad-host-target'
import type { WslConidiadIncumbent } from './wsl-conidiad-incumbent'

const { stopIncumbent, wakeStoppedManagedConidiad } = vi.hoisted(() => ({
  stopIncumbent: vi.fn(),
  wakeStoppedManagedConidiad: vi.fn()
}))
// The real fenced stop runs; only the lock, record and remote stop are faked.
vi.mock('../../managed-server/activation/conidiad-activation-lock', () => ({
  withConidiadActivationLock: async (_slot: unknown, run: (lock: unknown) => unknown) =>
    await run({ retain: () => {} })
}))
vi.mock('../../managed-server/activation/conidiad-activation-record-store', () => ({
  readConidiadActivationRecord: async () => ({ active: '1.4.269' })
}))
vi.mock(import('../../managed-server/lifecycle/conidiad-managed-remote-stop'), async (original) => ({
  ...(await original()),
  readRemoteConidiadManagedStopTarget: async () => ({
    state: 'ready',
    fencedManagedStop: true,
    context: {
      version: '1.4.269',
      runtimeId: 'test-runtime',
      instance: {
        pid: 1,
        startedAtMs: 2000,
        nonce: 'test-start',
        lockPath: '/home/qa/.conidia/conidiad.lock'
      }
    }
  })
}))
vi.mock('../../managed-server/lifecycle/conidiad-rollback-terminal-barrier', () => ({
  stopIncumbentBehindTerminalBarrier: stopIncumbent
}))
vi.mock('../../managed-server/lifecycle/conidiad-managed-wake', () => ({ wakeStoppedManagedConidiad }))

const { relaunchAsWslHost } = await import('./wsl-conidiad-host-relaunch')

const IDLE: ConidiadTerminalCensus = {
  liveSessions: 0,
  startedSinceActivation: 0,
  daemonProtocolVersion: null,
  inProcessSessions: 0,
  chatSessions: 0,
  answered: true
}

let environment = 0

function relaunch(census: ConidiadTerminalCensus, recounted: ConidiadTerminalCensus = census) {
  const incumbent: WslConidiadIncumbent = {
    census,
    readiness: null,
    recount: async () => ({ ...recounted, admissionClosedUntil: 60_000 }),
    releaseAdmission: async () => {}
  }
  // Restarts are remembered per environment for the session; keep cases independent.
  environment += 1
  return relaunchAsWslHost({
    environmentId: `wsl-${environment}`,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stubbed incumbent read and stop never touch the context.
    context: {} as ConidiadRemoteContext<WslConidiadHostTarget>,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked lock, record, stop and wake never read the slot.
    slot: {} as ConidiadSlotOptions,
    fullVersion: '1.4.269',
    paired: null,
    moveRunning: false,
    readIncumbent: async () => incumbent,
    reprobe: async () => ({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the relaunch only passes readiness through.
      readiness: {} as ServeReadiness,
      launch: 'wsl-host' as const
    })
  })
}

describe('relaunchAsWslHost', () => {
  beforeEach(() => {
    stopIncumbent.mockReset()
    wakeStoppedManagedConidiad.mockReset()
    stopIncumbent.mockResolvedValue({ state: 'retired' })
    wakeStoppedManagedConidiad.mockResolvedValue({ outcome: 'started' })
  })

  it('restarts a server with no terminals and no chats', async () => {
    const result = await relaunch(IDLE)
    expect(result).toMatchObject({ ready: true, deferredUpdate: null })
    expect(stopIncumbent).toHaveBeenCalledTimes(1)
    expect(wakeStoppedManagedConidiad).toHaveBeenCalledTimes(1)
  })

  it('keeps a server running a native chat with no terminals', async () => {
    const result = await relaunch({ ...IDLE, chatSessions: 1 })
    expect(result).toMatchObject({
      ready: true,
      deferredUpdate: { reason: expect.stringContaining('1 chat runs on it') }
    })
    expect(stopIncumbent).not.toHaveBeenCalled()
  })

  it('treats a server that cannot report its chats as running one', async () => {
    const { chatSessions: _, ...older } = IDLE
    for (const census of [older, { ...IDLE, chatSessions: null }]) {
      const result = await relaunch(census)
      expect(result).toMatchObject({
        ready: true,
        deferredUpdate: { reason: expect.stringContaining('could not tell whether a chat runs') }
      })
    }
    expect(stopIncumbent).not.toHaveBeenCalled()
  })

  it('keeps the server when a chat starts before the fenced recount', async () => {
    const result = await relaunch(IDLE, { ...IDLE, chatSessions: 2 })
    expect(result).toMatchObject({
      ready: true,
      deferredUpdate: { reason: expect.stringContaining('2 chats run on it') }
    })
    expect(stopIncumbent).not.toHaveBeenCalled()
    expect(wakeStoppedManagedConidiad).not.toHaveBeenCalled()
  })
})
