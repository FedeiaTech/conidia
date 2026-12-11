// Unreadable activation records must fail closed; treating them as absent could overwrite a live install and its rollback target.
import type { ConidiadHostTransport } from '../install/conidiad-host-transport'
import { RELAY_REMOTE_DIR } from '../install/remote-install-root'
import {
  CONIDIAD_ACTIVATION_FILENAME,
  emptyConidiadActivationRecord,
  parseConidiadActivationRecord,
  parseConidiadActivationRecordStrict,
  serializeConidiadActivationRecord,
  type ConidiadActivationReadResult,
  type ConidiadActivationRecord
} from './conidiad-activation-record'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readBoundedConidiadRemoteRecord,
  writeAtomicConidiadRemoteRecord
} from '../install/conidiad-remote-record-file'

const CONIDIAD_ACTIVATION_RECORD_MAX_BYTES = 64 * 1024

type ActivationRecordTarget = {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  signal?: AbortSignal
}

export function conidiadActivationPath(host: RemoteHostPlatform, remoteHome: string): string {
  return joinRemotePath(host, remoteHome, RELAY_REMOTE_DIR, CONIDIAD_ACTIVATION_FILENAME)
}

async function readActivationRecordState(
  options: ActivationRecordTarget
): Promise<ConidiadActivationReadResult> {
  const read = await readBoundedConidiadRemoteRecord(
    options,
    conidiadActivationPath(options.host, options.remoteHome),
    CONIDIAD_ACTIVATION_RECORD_MAX_BYTES
  )
  return read.state === 'absent' ? read : parseConidiadActivationRecord(read.raw)
}

export async function readConidiadActivationRecord(
  options: ActivationRecordTarget
): Promise<ConidiadActivationRecord> {
  const parsed = await readActivationRecordState(options)
  if (parsed.state === 'ok') {
    return parsed.record
  }
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's conidiad activation record: ${parsed.reason}`)
  }
  return emptyConidiadActivationRecord()
}

/** For a supervisor boot: only a missing file or an explicit null means nothing is active. */
export async function readConidiadActivationRecordStrict(
  options: ActivationRecordTarget
): Promise<ConidiadActivationRecord> {
  const path = conidiadActivationPath(options.host, options.remoteHome)
  const read = await readBoundedConidiadRemoteRecord(options, path, CONIDIAD_ACTIVATION_RECORD_MAX_BYTES)
  if (read.state === 'absent') {
    return emptyConidiadActivationRecord()
  }
  const parsed = parseConidiadActivationRecordStrict(read.raw)
  if (parsed.state !== 'ok') {
    throw new Error(
      `The activation record at ${path} is malformed (${parsed.state === 'absent' ? 'empty' : parsed.reason}).`
    )
  }
  return parsed.record
}

/** Refuse replacement of unreadable records, including schemas written by newer clients. */
export async function writeConidiadActivationRecord(
  options: ActivationRecordTarget,
  record: ConidiadActivationRecord
): Promise<void> {
  const existing = await readActivationRecordState(options)
  if (existing.state === 'unreadable') {
    throw new Error(`Refusing to overwrite this host's conidiad activation record: ${existing.reason}`)
  }
  await writeAtomicConidiadRemoteRecord(
    options,
    conidiadActivationPath(options.host, options.remoteHome),
    serializeConidiadActivationRecord(record)
  )
}
