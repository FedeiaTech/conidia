// Consume clean idle-stop evidence once; discard failed stops so later crashes cannot inherit it.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  CONIDIAD_IDLE_STOP_RECORD_FILENAME,
  ConidiadIdleStopRecordSchema,
  type ConidiadIdleStopRecord
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-idle-exit'
import type { ConidiadIdleExitEvidence } from './conidiad-idle-exit-monitor'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'

const RECORD_MAX_BYTES = 16 * 1024

export function conidiadIdleStopRecordPath(userDataPath: string): string {
  return join(userDataPath, CONIDIAD_IDLE_STOP_RECORD_FILENAME)
}

export function writeConidiadIdleStopRecord(
  userDataPath: string,
  evidence: ConidiadIdleExitEvidence,
  version: string
): void {
  const record: ConidiadIdleStopRecord = {
    schemaVersion: 1,
    kind: 'conidiad_idle_stop',
    pid: process.pid,
    version,
    quietSince: new Date(evidence.quietSince).toISOString(),
    stoppedAt: new Date(evidence.stoppedAt).toISOString(),
    idleTimeoutMs: evidence.timeoutMs
  }
  if (!writeDurableSecureJsonFile(conidiadIdleStopRecordPath(userDataPath), record)) {
    throw new Error('conidiad_idle_stop_record_permissions_unconfirmed')
  }
}

export function consumeConidiadIdleStopRecord(userDataPath: string): ConidiadIdleStopRecord | null {
  const path = conidiadIdleStopRecordPath(userDataPath)
  let record: ConidiadIdleStopRecord | null = null
  try {
    const raw = readNodeFileSyncWithinLimit(path, RECORD_MAX_BYTES).buffer.toString('utf8')
    record = ConidiadIdleStopRecordSchema.parse(JSON.parse(raw))
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    console.error('[conidiad] ignoring an unreadable idle-stop record:', error)
  }
  rmSync(path, { force: true })
  return record
}

export function discardConidiadIdleStopRecord(userDataPath: string): void {
  rmSync(conidiadIdleStopRecordPath(userDataPath), { force: true })
}
