import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const TXN = '5f0c1f0e-7a52-4d0e-9a0b-2f6a3c1d9e11'
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

/** Starts and cleanly stops a server host the way `conidia serve` does, under the given supervisor environment. */
async function runAndStop(variables: Record<string, string>, at?: string): Promise<string> {
  vi.resetModules()
  const channel = await import('./conidiad-supervisor-channel')
  const { startConidiadWithHost } = await import('./conidiad-lifecycle')
  const env: NodeJS.ProcessEnv = { ...variables }
  channel.takeConidiadSupervisorChannel(
    Object.assign(new EventEmitter(), { env, connected: true, send: () => true })
  )
  const root = at ?? mkdtempSync(join(tmpdir(), 'conidia-candidate-lock-'))
  roots.push(root)
  const host = await startConidiadWithHost(
    root,
    async () => ({}),
    () => {}
  )
  await host.stop()
  return join(root, 'conidiad.lock')
}

describe('a server started while the supervisor reserves the profile', () => {
  const CANDIDATE = { CONIDIA_SERVE_SUPERVISOR_IPC: '1', CONIDIA_SERVE_CANDIDATE_TXN: TXN }

  it('waits for the reservation to end when it is the candidate, and is refused otherwise', async () => {
    const root = mkdtempSync(join(tmpdir(), 'conidia-candidate-admission-'))
    roots.push(root)
    const { acquireProfileStateMaintenance } =
      await import('../../persistence/profile-state/access/profile-state-access')
    const reservation = acquireProfileStateMaintenance(root)
    try {
      await expect(runAndStop({}, root)).rejects.toThrow()
      const candidate = runAndStop(CANDIDATE, root)
      // Holding the instance lock is what the supervisor waits for before it ends the reservation.
      await vi.waitFor(() =>
        expect(JSON.parse(readFileSync(join(root, 'conidiad.lock'), 'utf8'))).toMatchObject({
          pid: process.pid
        })
      )
      reservation.release()
      await expect(candidate).resolves.toBe(join(root, 'conidiad.lock'))
    } finally {
      reservation.release()
    }
  })
})

describe('the instance lock a stopped server leaves', () => {
  it('stays behind, naming the process, when a candidate stops before its commit', async () => {
    const lock = await runAndStop({
      CONIDIA_SERVE_SUPERVISOR_IPC: '1',
      CONIDIA_SERVE_CANDIDATE_TXN: TXN
    })
    expect(JSON.parse(readFileSync(lock, 'utf8'))).toMatchObject({ pid: process.pid })
  })

  it('is removed by any other server that stops cleanly', async () => {
    expect(existsSync(await runAndStop({}))).toBe(false)
    expect(existsSync(await runAndStop({ CONIDIA_SERVE_SUPERVISOR_IPC: '1' }))).toBe(false)
  })
})
