import { randomUUID } from 'node:crypto'
import { CONIDIAD_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-node-runtime-identity'
import { CONIDIAD_NODE_RUNTIME_MARKER_FILENAME } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { CONIDIAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-executable'
import {
  CONIDIAD_PROFILE_PREFLIGHT_FLAG,
  CONIDIAD_PROFILE_PREFLIGHT_TIMEOUT_MS,
  CONIDIAD_RECORD_STARTUP_QUALIFICATION_ENV,
  parseConidiadProfilePreflight,
  type ConidiadPreflightRuntimeIdentity,
  type ConidiadProfilePreflightResponse
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-profile-preflight'
import { assertPosixConidiadHost } from './conidiad-remote-host-support'
import {
  conidiadWindowsNodeCommandLine,
  conidiadWindowsSlotOpCommand,
  readConidiadWindowsEncodedAnswer
} from './conidiad-remote-windows-node'
import { readWindowsConidiadSlotEntry } from './conidiad-remote-launch-windows'
import { CONIDIAD_WINDOWS_RUNTIME_MARKER } from '../host-state/conidiad-windows-host-script'
import { conidiadNodeSlotRuntimeCommand, selectConidiadSlotEntryCommand } from './conidiad-remote-runtime'
import { execCommand, isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'
import { SYSTEM_SSH_TRANSPORT_EXIT_CODE } from '../../ssh/system-transport/system-ssh-operation-lifecycle'
import { errorMessage } from '../../../shared/errors/error-message'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import type { ConidiadHostTransport } from './conidiad-host-transport'

/** The preflight timed out or lost its channel before the host answered, so it proves nothing about the host. */
export class ConidiadPreflightUnansweredError extends Error {
  constructor(cause: unknown) {
    super(errorMessage(cause), { cause })
    this.name = 'ConidiadPreflightUnansweredError'
  }
}

export function conidiadProfilePreflightCommand(
  host: RemoteHostPlatform,
  directory: string,
  nonce: string,
  probeDaemonsUnder?: string,
  recordStartupQualification = false
): string {
  assertPosixConidiadHost(host)
  const standalone = quotePosixShell(
    joinRemotePath(host, directory, CONIDIAD_STANDALONE_POSIX_EXECUTABLE)
  )
  // New candidates use either a standalone binary or pinned Node; host Node fallback could mask an incomplete slot.
  const marker = quotePosixShell(
    joinRemotePath(host, directory, CONIDIAD_NODE_RUNTIME_MARKER_FILENAME)
  )
  const launch = [
    'CONIDIA_BACKGROUND_LAUNCH=1',
    ...(recordStartupQualification ? [`${CONIDIAD_RECORD_STARTUP_QUALIFICATION_ENV}=1`] : []),
    '"$conidiad_runtime"',
    '${conidiad_entry:+"$conidiad_entry"}',
    CONIDIAD_PROFILE_PREFLIGHT_FLAG,
    quotePosixShell(nonce),
    ...(probeDaemonsUnder === undefined ? [] : [quotePosixShell(probeDaemonsUnder)])
  ].join(' ')
  return (
    `if [ -x ${standalone} ]; then conidiad_runtime=${standalone}; conidiad_entry=; ` +
    `elif [ -e ${marker} ]; then ${conidiadNodeSlotRuntimeCommand(host, directory)}${selectConidiadSlotEntryCommand(host, directory)}; ` +
    `else exit 78; fi; unset BUN_BE_BUN BUN_OPTIONS; ${launch}`
  )
}

/** Qualify the candidate; given the served data root, it also names the daemon generations alive there. */
export async function preflightInstalledConidiad(options: {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  remoteInstallDir: string
  probeDaemonsUnder?: string
  /** POSIX only: the candidate records its startup qualification once its full check passes. */
  recordStartupQualification?: boolean
  fullVersion: string
  /** Override for cross-version updates whose bundled Node differs from the running build's pin. */
  expectedRuntimeIdentity?: ConidiadPreflightRuntimeIdentity
  signal?: AbortSignal
}): Promise<ConidiadProfilePreflightResponse> {
  const nonce = randomUUID()
  const command = isWindowsRemoteHost(options.host)
    ? await windowsConidiadProfilePreflightCommand(options, nonce)
    : conidiadProfilePreflightCommand(
        options.host,
        options.remoteInstallDir,
        nonce,
        options.probeDaemonsUnder,
        options.recordStartupQualification
      )
  const output = await execPreflightCommand(options.conn, command, {
    signal: options.signal,
    timeoutMs: CONIDIAD_PROFILE_PREFLIGHT_TIMEOUT_MS,
    wrapCommand: !isWindowsRemoteHost(options.host)
  })
  return parseConidiadProfilePreflight(
    output,
    nonce,
    options.expectedRuntimeIdentity ?? [
      CONIDIAD_NODE_RUNTIME_IDENTITY,
      { runtime: 'bun', runtimeVersion: '*' }
    ],
    options.fullVersion
  )
}

async function execPreflightCommand(
  conn: ConidiadHostTransport,
  command: string,
  options: NonNullable<Parameters<typeof execCommand>[2]>
): Promise<string> {
  const systemSsh = conn.usesSystemSshTransport?.() === true
  try {
    return await execCommand(conn, command, options)
  } catch (error) {
    // Only the remote command's own exit is the host's answer; OpenSSH exits 255 for itself.
    const hostExited =
      isSshCommandExitError(error) &&
      !(systemSsh && error.exitCode === SYSTEM_SSH_TRANSPORT_EXIT_CODE)
    if (hostExited || options.signal?.aborted) {
      throw error
    }
    throw new ConidiadPreflightUnansweredError(error)
  }
}

// Windows uses plain argv; conidiad opens no window and needs no background-launch environment.
async function windowsConidiadProfilePreflightCommand(
  options: {
    conn: ConidiadHostTransport
    host: RemoteHostPlatform
    remoteInstallDir: string
    probeDaemonsUnder?: string
    signal?: AbortSignal
  },
  nonce: string
): Promise<string> {
  const { host, remoteInstallDir } = options
  const slotAnswer = await execPreflightCommand(
    options.conn,
    conidiadWindowsSlotOpCommand(host, remoteInstallDir, 'slot-runtime', [remoteInstallDir]),
    { signal: options.signal, wrapCommand: false }
  )
  const runtime = readConidiadWindowsEncodedAnswer(slotAnswer, CONIDIAD_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this conidiad slot needs.')
  }
  const slotEntry = readWindowsConidiadSlotEntry(slotAnswer, host, remoteInstallDir)
  return conidiadWindowsNodeCommandLine(runtime, [
    ...(slotEntry ? [slotEntry] : []),
    CONIDIAD_PROFILE_PREFLIGHT_FLAG,
    nonce,
    ...(options.probeDaemonsUnder === undefined ? [] : [options.probeDaemonsUnder])
  ])
}
