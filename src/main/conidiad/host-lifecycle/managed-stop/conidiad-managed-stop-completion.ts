// Request shutdown without signaling; only kernel identity, owner change or PID absence proves exit.
import { setTimeout as delay } from 'node:timers/promises'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  ConidiadManagedStopRequestSchema,
  conidiadManagedStopRequestKey,
  type ConidiadManagedStopInstance,
  type ConidiadManagedStopRequest,
  type ConidiadManagedStopVerdict
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import {
  compareConidiadProcessIdentity,
  recordedConidiadProcessIncarnation,
  type ConidiadProcessIdentityReaders,
  type ConidiadRecordedIdentity
} from '../../instance-lock/conidiad-process-start-time'
import { getPsProcessIdentityAsync } from '../../../daemon/endpoint/identity/daemon-process-identity-query'
import {
  hasErrorCode,
  inspectProcessSignal
} from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { persistConidiadCompletedStopReceipt } from './conidiad-completed-stop-receipt'
import { readConidiadManagedStopDecision } from './conidiad-managed-stop-decision'
import { withdrawConidiadManagedStopRequest } from './conidiad-managed-stop-cancellation'
import {
  conidiadInstanceLockNames,
  conidiadManagedStopRequestPath,
  readConidiadInstanceLockNaming,
  readConidiadManagedStopRequest
} from './conidiad-managed-stop-request'
import {
  CONIDIAD_STOP_COMPLETION_POLL_ATTEMPTS,
  CONIDIAD_STOP_COMPLETION_POLL_MS
} from './conidiad-stop-deadlines'

type ConidiadProcessProbe = (pid: number) => 'alive' | 'missing' | 'unverifiable'

export type ConidiadManagedStopCompletionOptions = ConidiadProcessIdentityReaders & {
  probeProcess?: ConidiadProcessProbe
  sleep?: () => Promise<void>
  attempts?: number
  now?: () => Date
}

function defaultProbe(pid: number): ReturnType<ConidiadProcessProbe> {
  const signal = inspectProcessSignal(pid)
  // EPERM proves some process holds the PID; it cannot prove ours exited.
  return signal === 'occupied' ? 'alive' : signal === 'missing' ? 'missing' : 'unverifiable'
}

async function observeInstance(
  instance: ConidiadManagedStopInstance,
  recorded: ConidiadRecordedIdentity,
  options: ConidiadManagedStopCompletionOptions
): Promise<ConidiadManagedStopVerdict> {
  const probe = (options.probeProcess ?? defaultProbe)(instance.pid)
  if (probe !== 'alive') {
    return probe === 'missing' ? 'exited' : 'unverifiable'
  }
  // macOS reads start time by forking setuid ps: run it async so polls never block this loop.
  // Linux procfs, Windows kernel reads and recorded incarnations stay with the sync readers.
  const startedAtMs =
    process.platform !== 'darwin' ||
    options.startedAtMs ||
    recordedConidiadProcessIncarnation(recorded)
      ? undefined
      : ((await getPsProcessIdentityAsync(instance.pid))?.startedAtMs ?? null)
  // Wall-clock drift alone cannot prove PID reuse.
  const identity = compareConidiadProcessIdentity(
    instance.pid,
    recorded,
    startedAtMs === undefined ? options : { ...options, startedAtMs: () => startedAtMs }
  )
  return identity === 'differs' ? 'exited' : identity === 'unproven' ? 'unverifiable' : 'live'
}

/** Recover incarnation data from the lock for older clients that omit it. */
function recordedIdentity(instance: ConidiadManagedStopInstance): ConidiadRecordedIdentity {
  if (recordedConidiadProcessIncarnation(instance)) {
    return instance
  }
  let record: ConidiadRecordedIdentity | null = null
  try {
    record = readConidiadInstanceLockNaming(instance)
  } catch {
    return instance
  }
  if (!record) {
    return instance
  }
  return { ...instance, ...recordedConidiadProcessIncarnation(record), identity: record.identity }
}

export async function completeConidiadManagedStop(
  input: ConidiadManagedStopRequest,
  options: ConidiadManagedStopCompletionOptions = {}
): Promise<ConidiadManagedStopVerdict> {
  const request = ConidiadManagedStopRequestSchema.parse(input)
  const attempts = options.attempts ?? CONIDIAD_STOP_COMPLETION_POLL_ATTEMPTS
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 240) {
    throw new Error('conidiad_managed_stop_invalid_attempts')
  }
  const completed = (): 'exited' => {
    persistConidiadCompletedStopReceipt(request, (options.now ?? (() => new Date()))())
    return 'exited'
  }
  const recorded = recordedIdentity(request.instance)
  let verdict = await observeInstance(request.instance, recorded, options)
  if (verdict !== 'live') {
    return verdict === 'exited' ? completed() : verdict
  }
  if (!lockStillNamesInstance(request.instance)) {
    // A live process that relinquished its lock is no longer ours to address.
    return 'unverifiable'
  }
  if (readConidiadManagedStopDecision(request) === 'canceled') {
    return 'live'
  }
  const requestPath = conidiadManagedStopRequestPath(request.instance)
  if (!existingRequestMatches(requestPath, request)) {
    return 'unverifiable'
  }
  if (!writeDurableSecureJsonFile(requestPath, request)) {
    throw new Error('conidiad_managed_stop_request_permissions_unconfirmed')
  }
  // A cancel between the first check and write had no request file to remove.
  if (readConidiadManagedStopDecision(request) === 'canceled') {
    withdrawConidiadManagedStopRequest(request)
    return 'live'
  }
  for (let attempt = 0; attempt < attempts; attempt++) {
    await (options.sleep ?? (() => delay(CONIDIAD_STOP_COMPLETION_POLL_MS)))()
    verdict = await observeInstance(request.instance, recorded, options)
    if (verdict !== 'live') {
      return verdict === 'exited' ? completed() : verdict
    }
  }
  return 'live'
}

function lockStillNamesInstance(instance: ConidiadManagedStopInstance): boolean {
  try {
    return conidiadInstanceLockNames(instance)
  } catch {
    return false
  }
}

function existingRequestMatches(path: string, request: ConidiadManagedStopRequest): boolean {
  try {
    return (
      conidiadManagedStopRequestKey(readConidiadManagedStopRequest(path)) ===
      conidiadManagedStopRequestKey(request)
    )
  } catch (error) {
    return hasErrorCode(error, 'ENOENT')
  }
}
