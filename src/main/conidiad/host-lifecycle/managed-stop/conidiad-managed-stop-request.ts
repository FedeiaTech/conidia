import { createHash } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import {
  CONIDIAD_MANAGED_STOP_REQUEST_MAX_BYTES,
  CONIDIAD_MANAGED_STOP_REQUEST_PREFIX,
  ConidiadManagedStopRequestSchema,
  type ConidiadManagedStopContext,
  type ConidiadManagedStopInstance,
  type ConidiadManagedStopRequest
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import {
  readConidiadInstanceLockRecord,
  type ConidiadLockRecord
} from '../../instance-lock/conidiad-instance-lock-record'

/** Nonce-scoped paths prevent requests from addressing a previous instance. */
export function conidiadManagedStopRequestPath(instance: ConidiadManagedStopInstance): string {
  const digest = createHash('sha256').update(instance.nonce).digest('hex')
  return join(dirname(instance.lockPath), `${CONIDIAD_MANAGED_STOP_REQUEST_PREFIX}.${digest}`)
}

export function readConidiadManagedStopRequest(path: string): ConidiadManagedStopRequest {
  if (!lstatSync(path).isFile()) {
    throw new Error('conidiad_managed_stop_request_not_regular_file')
  }
  const { buffer } = readNodeFileSyncWithinLimit(path, CONIDIAD_MANAGED_STOP_REQUEST_MAX_BYTES)
  return ConidiadManagedStopRequestSchema.parse(JSON.parse(buffer.toString('utf8')))
}

function sameConidiadManagedStopInstance(
  left: ConidiadManagedStopInstance,
  right: Pick<ConidiadManagedStopInstance, 'pid' | 'startedAtMs' | 'nonce'>
): boolean {
  return (
    left.pid === right.pid && left.startedAtMs === right.startedAtMs && left.nonce === right.nonce
  )
}

export function conidiadInstanceLockNames(instance: ConidiadManagedStopInstance): boolean {
  return readConidiadInstanceLockNaming(instance) !== null
}

export function readConidiadInstanceLockNaming(
  instance: ConidiadManagedStopInstance
): ConidiadLockRecord | null {
  if (!lstatSync(instance.lockPath).isFile()) {
    return null
  }
  const record = readConidiadInstanceLockRecord(instance.lockPath)
  return record !== null && sameConidiadManagedStopInstance(instance, record) ? record : null
}

export function validateConidiadManagedStopRequest(
  context: ConidiadManagedStopContext,
  requestPath: string
): ConidiadManagedStopRequest {
  const request = readConidiadManagedStopRequest(requestPath)
  if (
    request.version !== context.version ||
    request.runtimeId !== context.runtimeId ||
    // Windows clients and servers may use different separators for the same lock.
    resolve(request.instance.lockPath) !== resolve(context.instance.lockPath) ||
    !sameConidiadManagedStopInstance(request.instance, context.instance)
  ) {
    throw new Error('conidiad_managed_stop_request_identity_mismatch')
  }
  if (!conidiadInstanceLockNames(context.instance)) {
    throw new Error('conidiad_managed_stop_instance_lock_changed')
  }
  return request
}
