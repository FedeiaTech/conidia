import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { format } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { setupFailure } from '../../ssh/host-server/ssh-host-server-setup-failure'
import { sshHostServerSetupRemedy } from '../../../shared/remote-runtime/ssh/ssh-host-server-setup-remedy'
import { CONIDIAD_STARTUP_FAILURE_PREFIX } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-startup-failure'
import {
  acquireConidiadInstanceLock,
  CONIDIAD_LOCK_FILE_NAME
} from '../../conidiad/instance-lock/conidiad-instance-lock'
import { ConidiadInstanceLockError } from '../../conidiad/instance-lock/conidiad-data-root-privacy'
import type { ConidiadHostTransport } from '../install/conidiad-host-transport'
import type * as RuntimeControl from '../install/conidiad-remote-runtime-control'
import type * as LogTail from '../install/conidiad-remote-log-tail'
import { ensureConidiadSlotServing, type ConidiadSlotOptions } from './conidiad-recovery-slot'

// Host answers in order: slot liveness before the launch, then the data-root owner probe after it failed.
const host = vi.hoisted((): { exec: string[]; log: string } => ({ exec: [], log: '' }))
vi.mock('../install/conidiad-remote-runtime-control', async (importOriginal) => ({
  ...(await importOriginal<typeof RuntimeControl>()),
  execConidiadRemote: async () => host.exec.shift() ?? 'UNKNOWN',
  // The launched conidiad exits before readiness, as one refused the instance lock does.
  launchConidiadAndAwaitReadiness: async () => ({ state: 'pending' })
}))
vi.mock('../install/conidiad-remote-log-tail', async (importOriginal) => {
  const actual = await importOriginal<typeof LogTail>()
  // The real parser applies the same bounds and redaction as a host read.
  const withConidiadLogTail: typeof actual.withConidiadLogTail = async (target, _dir, message) =>
    `${message}\nLast lines of conidiad.log:\n${actual.parseConidiadLogTail(target.host, host.log)}`
  return { ...actual, withConidiadLogTail }
})

const options: ConidiadSlotOptions = {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked runtime control answers every host command this test reaches.
  conn: {} as ConidiadHostTransport,
  host: getRemoteHostPlatform('linux-x64'),
  remoteHome: '/home/u',
  nodePath: 'node',
  userDataDir: '/home/u/.conidia',
  bindHost: '127.0.0.1',
  port: 6768
}
const identity = { version: '0.1.0+a67f', remoteDir: '/home/u/.conidia-remote/conidiad', buildHash: 'h' }

let dataRoot = ''

/** What conidiad's failStartup writes to conidiad.log when acquiring the data root's lock is refused. */
function refusedStartupFailure(): string {
  try {
    acquireConidiadInstanceLock(dataRoot)
    throw new Error('expected the acquire to be refused')
  } catch (error) {
    return format(CONIDIAD_STARTUP_FAILURE_PREFIX, error)
  }
}

function heldLockStartupFailure(): string {
  const lock = acquireConidiadInstanceLock(dataRoot)
  try {
    return refusedStartupFailure()
  } finally {
    lock.release()
  }
}

async function failedStart(): Promise<unknown> {
  return await ensureConidiadSlotServing(options, identity).then(
    () => {
      throw new Error('expected the start to fail')
    },
    (error: unknown) => error
  )
}

describe('ensureConidiadSlotServing', () => {
  beforeEach(() => {
    dataRoot = mkdtempSync(join(tmpdir(), 'conidiad-recovery-slot-'))
    host.exec = ['DEAD', `LIVE ${CONIDIAD_LOCK_FILE_NAME} ${process.pid}`]
    host.log = heldLockStartupFailure()
  })
  afterEach(() => rmSync(dataRoot, { recursive: true, force: true }))

  it('tells the user to stop the conidiad that holds the data root', async () => {
    const failure = setupFailure(await failedStart())
    expect(failure.detail).toContain(`(pid ${process.pid},`)
    expect(sshHostServerSetupRemedy(failure.code)).toBe('stop-unmanaged-runtime')
  })

  it.each(['CLEAR', `LIVE ${CONIDIAD_LOCK_FILE_NAME} 4242`])(
    'keeps a plain retry when the refused owner no longer holds the data root (%s)',
    async (owner) => {
      host.exec = ['DEAD', owner]
      expect(setupFailure(await failedStart()).code).toBeUndefined()
    }
  )

  it('keeps a plain retry when conidiad refused a lock that is still being written', async () => {
    writeFileSync(join(dataRoot, CONIDIAD_LOCK_FILE_NAME), '{')
    host.log = refusedStartupFailure()
    expect(host.log).toContain("code: 'conidiad_instance_lock_held'")
    expect(setupFailure(await failedStart()).code).toBeUndefined()
  })

  it('keeps a plain retry when a later startup failure follows the refusal', async () => {
    host.log += `\n${format(CONIDIAD_STARTUP_FAILURE_PREFIX, new Error('EADDRINUSE'))}`
    expect(setupFailure(await failedStart()).code).toBeUndefined()
  })

  it('keeps a plain retry when conidiad could not judge a holder on another machine', async () => {
    host.log = format(
      CONIDIAD_STARTUP_FAILURE_PREFIX,
      new ConidiadInstanceLockError('conidiad_instance_lock_holder_unverifiable', 'held on login1')
    )
    expect(setupFailure(await failedStart()).code).toBeUndefined()
  })
})
