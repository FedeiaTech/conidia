// Readiness and instance-lock records must agree before the slot's own build requests a stop.
import { randomUUID } from 'node:crypto'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  selectConidiadSlotEntryCommand,
  selectConidiadSlotRuntimeCommand
} from '../install/conidiad-remote-runtime'
import { readWindowsConidiadSlotEntry } from '../install/conidiad-remote-launch-windows'
import {
  parseConidiadReadinessWaitOutput,
  readConidiadReadinessNowCommand
} from '../install/conidiad-remote-readiness-wait'
import { execConidiadRemote } from '../install/conidiad-remote-runtime-control'
import { readBoundedConidiadRemoteRecord } from '../install/conidiad-remote-record-file'
import { conidiadSlotDir, type ConidiadSlotOptions } from '../activation/conidiad-recovery-slot'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  conidiadWindowsNodeCommandLine,
  conidiadWindowsSlotOpCommand,
  readConidiadWindowsEncodedAnswer
} from '../install/conidiad-remote-windows-node'
import { CONIDIAD_WINDOWS_RUNTIME_MARKER } from '../host-state/conidiad-windows-host-script'
import { CONIDIAD_LOCK_FILE_NAME } from '../../conidiad/instance-lock/conidiad-instance-lock'
import { parseConidiadInstanceLockRecord } from '../../conidiad/instance-lock/conidiad-instance-lock-record'
import {
  CONIDIAD_CANCEL_MANAGED_STOP_FLAG,
  CONIDIAD_COMPLETE_MANAGED_STOP_FLAG,
  CONIDIAD_MANAGED_STOP_REQUEST_FILE_FLAG,
  CONIDIAD_STOP_REQUESTS_CAPABILITY,
  ConidiadManagedStopCancellationSchema,
  ConidiadManagedStopCompletionSchema,
  type ConidiadManagedStopCancellation,
  type ConidiadManagedStopCompletion,
  type ConidiadManagedStopContext,
  type ConidiadManagedStopRequest
} from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'

const LOCK_RECORD_MAX_BYTES = 64 * 1024

export class ConidiadManagedStopDispatchExpiredError extends Error {
  constructor() {
    super('The admission fence went stale before the stop could be sent. Conidiad keeps serving.')
  }
}

export function createConidiadManagedStopRequest(
  context: ConidiadManagedStopContext,
  transactionId: string,
  admissionDeadline?: number
): ConidiadManagedStopRequest {
  const request = { ...context, transactionId, retireIdleDaemon: true as const }
  return admissionDeadline === undefined
    ? { ...request, schemaVersion: 1 }
    : { ...request, schemaVersion: 2, admissionDeadline }
}

export type ConidiadManagedStopTarget =
  | { state: 'ready'; context: ConidiadManagedStopContext; fencedManagedStop: boolean }
  | { state: 'refused'; verdict: 'unverifiable'; code: string; reason: string }

function refused(code: string, reason: string): ConidiadManagedStopTarget {
  return { state: 'refused', verdict: 'unverifiable', code, reason }
}

export async function readRemoteConidiadManagedStopTarget(
  options: ConidiadSlotOptions,
  version: string
): Promise<ConidiadManagedStopTarget> {
  const slotDir = conidiadSlotDir(options, version)
  const readiness = parseConidiadReadinessWaitOutput(
    options.host,
    await execConidiadRemote(options, readConidiadReadinessNowCommand(options.host, slotDir))
  )
  if (readiness.state !== 'ready' || !readiness.readiness.health) {
    return refused(
      'conidiad_managed_stop_readiness_unverifiable',
      `conidiad ${version} has no readable readiness record, so the running instance is unknown.`
    )
  }
  const { health, runtimeId } = readiness.readiness
  if (health.stopRequests !== CONIDIAD_STOP_REQUESTS_CAPABILITY) {
    return refused(
      'conidiad_managed_stop_unsupported',
      `conidiad ${version} predates managed stop requests; it can only be stopped by signal.`
    )
  }
  const lockPath = joinRemotePath(options.host, options.userDataDir, CONIDIAD_LOCK_FILE_NAME)
  const lockRead = await readBoundedConidiadRemoteRecord(options, lockPath, LOCK_RECORD_MAX_BYTES)
  const lock = lockRead.state === 'present' ? parseConidiadInstanceLockRecord(lockRead.raw) : null
  if (!lock || lock.pid !== health.pid || !runtimeId) {
    return refused(
      'conidiad_managed_stop_instance_unverifiable',
      `The instance lock does not name the conidiad ${version} that published readiness.`
    )
  }
  return {
    state: 'ready',
    fencedManagedStop: health.fencedManagedStop === true,
    context: {
      version,
      runtimeId,
      instance: {
        pid: lock.pid,
        startedAtMs: lock.startedAtMs,
        // Newer slots use boot/start ticks to avoid wall-clock drift; older readers drop them.
        ...(lock.linuxStartTicks && lock.bootId
          ? { linuxStartTicks: lock.linuxStartTicks, bootId: lock.bootId }
          : {}),
        nonce: lock.nonce,
        lockPath
      }
    }
  }
}

export async function completeRemoteConidiadManagedStop(
  options: ConidiadSlotOptions,
  request: ConidiadManagedStopRequest,
  stillFenced?: () => boolean
): Promise<ConidiadManagedStopCompletion> {
  const beforeDispatch =
    stillFenced &&
    (() => {
      if (!stillFenced()) {
        throw new ConidiadManagedStopDispatchExpiredError()
      }
    })
  return ConidiadManagedStopCompletionSchema.parse(
    await runSlotCommand(options, request, CONIDIAD_COMPLETE_MANAGED_STOP_FLAG, beforeDispatch)
  )
}

export async function cancelRemoteConidiadManagedStop(
  options: ConidiadSlotOptions,
  request: ConidiadManagedStopRequest
): Promise<ConidiadManagedStopCancellation> {
  return ConidiadManagedStopCancellationSchema.parse(
    await runSlotCommand(options, request, CONIDIAD_CANCEL_MANAGED_STOP_FLAG)
  )
}

// The slot's own build owns its stop-request format.
async function runSlotCommand(
  options: ConidiadSlotOptions,
  request: ConidiadManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<unknown> {
  const slotDir = conidiadSlotDir(options, request.version)
  const output = isWindowsRemoteHost(options.host)
    ? await runWindowsSlotCommand(options, slotDir, request, flag, beforeDispatch)
    : await execConidiadRemote(
        options,
        `${selectConidiadSlotRuntimeCommand(options.host, slotDir, options.nodePath)} && ` +
          `${selectConidiadSlotEntryCommand(options.host, slotDir)}; ` +
          `unset BUN_BE_BUN BUN_OPTIONS; ` +
          `"$conidiad_runtime" \${conidiad_entry:+"$conidiad_entry"} ${flag} ${quotePosixShell(JSON.stringify(request))}`,
        options.signal,
        beforeDispatch
      )
  const line = output
    .trim()
    .split('\n')
    .findLast((candidate) => candidate.trim().startsWith('{'))
  if (!line) {
    throw new Error('conidiad managed stop command returned no verifiable answer')
  }
  const parsed: unknown = JSON.parse(line)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('conidiad managed stop command returned no verifiable answer')
  }
  if (!('transactionId' in parsed) || parsed.transactionId !== request.transactionId) {
    throw new Error('conidiad managed stop command answered another transaction')
  }
  if (
    request.schemaVersion === 2 &&
    (!('schemaVersion' in parsed) ||
      parsed.schemaVersion !== 2 ||
      !('admissionDeadline' in parsed) ||
      parsed.admissionDeadline !== request.admissionDeadline)
  ) {
    throw new Error('conidiad managed stop command did not confirm the admission deadline')
  }
  if (
    request.schemaVersion === 2 &&
    flag === CONIDIAD_CANCEL_MANAGED_STOP_FLAG &&
    (!('outcome' in parsed) || (parsed.outcome !== 'canceled' && parsed.outcome !== 'dispatched'))
  ) {
    throw new Error('conidiad managed stop command did not confirm the stop decision')
  }
  return parsed
}

// Stage JSON on Windows to avoid two command-line quoting layers.
async function runWindowsSlotCommand(
  options: ConidiadSlotOptions,
  slotDir: string,
  request: ConidiadManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<string> {
  const slotAnswer = await execConidiadRemote(
    options,
    conidiadWindowsSlotOpCommand(options.host, slotDir, 'slot-runtime', [slotDir])
  )
  const runtime = readConidiadWindowsEncodedAnswer(slotAnswer, CONIDIAD_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this conidiad slot needs.')
  }
  const entry = readWindowsConidiadSlotEntry(slotAnswer, options.host, slotDir)
  const staged = joinRemotePath(options.host, slotDir, `.conidiad-stop-command-${randomUUID()}.json`)
  let removeStaged = true
  try {
    await options.conn.writeFile(staged, JSON.stringify(request), {
      hostPlatform: options.host,
      signal: options.signal
    })
    return await execConidiadRemote(
      options,
      conidiadWindowsNodeCommandLine(runtime, [
        ...(entry ? [entry] : []),
        flag,
        CONIDIAD_MANAGED_STOP_REQUEST_FILE_FLAG,
        staged
      ]),
      options.signal,
      beforeDispatch
    )
  } catch (error) {
    // Unconfirmed commands may still be reading the staged request.
    removeStaged = !isUnconfirmedSshCommandTermination(error)
    throw error
  } finally {
    if (removeStaged) {
      await execConidiadRemote(
        options,
        conidiadWindowsSlotOpCommand(options.host, slotDir, 'remove-file', [staged])
      ).catch(() => {})
    }
  }
}
