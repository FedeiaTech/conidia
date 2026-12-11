import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { preflightProfileStateRuntime } from '../../persistence/profile-state/startup/profile-state-runtime-preflight'
import {
  CONIDIAD_RECORD_STARTUP_QUALIFICATION_ENV,
  CONIDIAD_STARTUP_PREFLIGHT_FLAG,
  CONIDIAD_PROFILE_PREFLIGHT_TIMEOUT_MS,
  parseConidiadProfilePreflight,
  conidiadProfilePreflightResponseSchema,
  type ConidiadPreflightRuntimeIdentity,
  type ConidiadProfilePreflightResponse
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-profile-preflight'
import { readConidiadArtifactIdentity } from '../artifact-slots/conidiad-artifact-identity'
import { CONIDIAD_EXIT_CONFIGURATION } from '../serve-startup/conidiad-configuration-exit'
import {
  CONIDIAD_SERVER_ENTRY_FILENAME,
  CONIDIAD_VERSION_FILENAME
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { CONIDIAD_CANDIDATE_COMMIT_PROOF } from '../../../shared/remote-runtime/serve-supervisor/conidiad-supervised-update-handoff'
import { CONIDIAD_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-node-runtime-identity'
import { isBunCompiledExecutable } from '../../../shared/runtime/bun-compiled-executable'
import { deleteEnvKeys } from '../../../shared/runtime/install-sibling-require'
import { runProcess } from '@conidia/process-host'
import { preflightConidiadNativeRuntime } from '../native-runtime/conidiad-runtime-native-preflight'
import { conidiadCompileCacheEnv } from './conidiad-compile-cache'
import {
  consumeConidiadStartupQualification,
  discardConidiadStartupQualification,
  isQualifiableConidiadSlot,
  conidiadStartupQualificationKey,
  conidiadStartupQualificationUnchangedBy,
  recordConidiadStartupQualification
} from './conidiad-startup-qualification'
import {
  isRunningAsBundledConidiadRuntime,
  ConidiadBundledRuntimeError,
  resolveBundledConidiadSlot
} from './conidiad-bundled-runtime'

let pendingQualification: { directory: string; key: string } | null = null
// The last marker write; recording fails open, so it never rejects.
let markerRecording: Promise<void> = Promise.resolve()

/** Qualify packaged startup before touching profile indexes, data-root locks or imports. */
export async function preflightBundledConidiadStartup(): Promise<boolean> {
  const directory = resolveBundledConidiadSlot()
  if (!isRunningAsBundledConidiadRuntime(directory)) {
    return false
  }
  const identity = await readInstalledVersion(directory)
  // Windows' child also proves the process identity table, which depends on host services.
  const key =
    process.platform === 'win32' || !(await isQualifiableConidiadSlot(directory))
      ? null
      : await conidiadStartupQualificationKey(directory, identity).catch(() => null)
  if (key && (await consumeConidiadStartupQualification(directory, key))) {
    pendingQualification = { directory, key }
    return true
  }
  try {
    await runStartupPreflightChild(directory, identity)
  } catch (error) {
    if (key) {
      await discardConidiadStartupQualification(directory)
    }
    throw error
  }
  pendingQualification = key ? { directory, key } : null
  return false
}

/** node-pty failed to load at spawn: the next launch must re-probe and report why. */
export async function discardBundledConidiadStartupQualification(): Promise<void> {
  pendingQualification = null
  // A record still renaming its marker into place would recreate it after an earlier unlink.
  await markerRecording
  const directory = resolveBundledConidiadSlot()
  if (process.platform !== 'win32' && (await isQualifiableConidiadSlot(directory))) {
    await discardConidiadStartupQualification(directory)
  }
}

/** A launch whose node-pty probe did not pass must not let the next one skip either probe. */
export function forgetBundledConidiadStartupQualification(): void {
  pendingQualification = null
}

function currentConidiadPreflightRuntimeIdentity(): ConidiadPreflightRuntimeIdentity {
  return isBunCompiledExecutable()
    ? { runtime: 'bun', runtimeVersion: process.versions.bun ?? process.versions.node }
    : CONIDIAD_NODE_RUNTIME_IDENTITY
}

async function runStartupPreflightChild(directory: string, identity: string): Promise<void> {
  const nonce = randomUUID()
  const compiled = isBunCompiledExecutable()
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CONIDIA_BACKGROUND_LAUNCH: '1',
    ...conidiadCompileCacheEnv(directory)
  }
  if (compiled) {
    deleteEnvKeys(env, ['BUN_BE_BUN', 'BUN_OPTIONS'])
  }
  // Keep disposable SQLite ownership and native state out of the serving process.
  const result = await runProcess({
    program: process.execPath,
    args: compiled
      ? [CONIDIAD_STARTUP_PREFLIGHT_FLAG, nonce]
      : [join(directory, CONIDIAD_SERVER_ENTRY_FILENAME), CONIDIAD_STARTUP_PREFLIGHT_FLAG, nonce],
    // Reuse the serving runtime code cache for this identical bundle.
    env,
    timeoutMs: CONIDIAD_PROFILE_PREFLIGHT_TIMEOUT_MS,
    maxOutputBytes: 64 * 1024,
    terminationBarrier: true
  })
  if (result.code !== 0 || result.timedOut || result.outputTruncated) {
    const Failure = result.code === CONIDIAD_EXIT_CONFIGURATION ? ConidiadBundledRuntimeError : Error
    throw new Failure(`The bundled Conidia runtime failed readiness: ${result.stderr}`)
  }
  try {
    parseConidiadProfilePreflight(
      result.stdout,
      nonce,
      currentConidiadPreflightRuntimeIdentity(),
      identity
    )
  } catch (cause) {
    throw new ConidiadBundledRuntimeError('The bundled runtime returned invalid readiness identity', {
      cause
    })
  }
}

/** Call once readiness is published: only a launch that got there lets the next one skip. */
export async function confirmBundledConidiadStartupQualified(): Promise<void> {
  const qualified = pendingQualification
  pendingQualification = null
  if (qualified) {
    markerRecording = recordConidiadStartupQualification(qualified.directory, qualified.key)
    await markerRecording
  }
}

export async function runConidiadProfilePreflight(
  nonce: string | undefined,
  options: { nativeFeatures?: boolean; servedUserDataPath?: string } = {}
): Promise<void> {
  const checkedNonce = z.string().uuid().parse(nonce)
  const directory = resolveBundledConidiadSlot()
  // Host Node rollback launchers do not serve the bundled slot.
  const bundled = isRunningAsBundledConidiadRuntime(directory)
  const fullCheck = async () => {
    let artifactVersion: string
    try {
      artifactVersion = await readConidiadArtifactIdentity(directory)
    } catch (cause) {
      throw new ConidiadBundledRuntimeError(
        'The bundled Conidia artifacts are incomplete or altered',
        {
          cause
        }
      )
    }
    const result = await preflightProfileStateRuntime()
    if (bundled) {
      await preflightConidiadNativeRuntime(options)
    }
    return { artifactVersion, result }
  }
  // A stager asks the candidate itself to vouch for the slot it just fully checked.
  const installed =
    options.nativeFeatures === true &&
    process.env[CONIDIAD_RECORD_STARTUP_QUALIFICATION_ENV] === '1' &&
    process.platform !== 'win32' &&
    (await isQualifiableConidiadSlot(directory)) &&
    bundled
      ? await readInstalledVersion(directory)
      : null
  const { value, key } =
    installed === null
      ? { value: await fullCheck(), key: null }
      : await conidiadStartupQualificationUnchangedBy(directory, installed, fullCheck)
  const { artifactVersion, result } = value
  const startupQualified = key !== null && artifactVersion === installed
  if (startupQualified) {
    await recordConidiadStartupQualification(directory, key)
  }
  const runtimeIdentity = isBunCompiledExecutable()
    ? { runtime: 'bun' as const, runtimeVersion: process.versions.bun ?? process.versions.node }
    : { runtime: 'node' as const, runtimeVersion: process.versions.node }
  const servedDaemonProbe =
    options.servedUserDataPath === undefined
      ? null
      : await readServedDaemonProbe(options.servedUserDataPath)
  const response: ConidiadProfilePreflightResponse = {
    type: 'conidia_profile_state_ready',
    nonce: checkedNonce,
    ...runtimeIdentity,
    artifactVersion,
    ...result,
    ...(servedDaemonProbe === null ? {} : servedDaemonProbe),
    candidateCommit: CONIDIAD_CANDIDATE_COMMIT_PROOF,
    ...(startupQualified ? { startupQualified } : {})
  }
  console.log(JSON.stringify(response))
}

/** The served data root, never this probe's own, decides which daemons a restart must reach. */
async function readServedDaemonProbe(servedUserDataPath: string): Promise<{
  liveDaemonProtocols: number[] | null
  daemonProtocol?: { protocolVersion: number; previousProtocolVersions: number[] }
}> {
  // A failed probe leaves the crossing unverifiable; it must not fail the candidate itself.
  try {
    // Import lazily: startup preflight loads this module and needs no daemon code.
    const [{ listLiveDaemonProtocols }, { daemonRuntimeDirFor }, protocol] = await Promise.all([
      import('../../daemon/launch/daemon-generation-liveness'),
      import('../../daemon/endpoint/publication/daemon-runtime-dir'),
      import('../../daemon/protocol/daemon-protocol-version')
    ])
    const daemonProtocol = {
      protocolVersion: protocol.PROTOCOL_VERSION,
      previousProtocolVersions: [...protocol.PREVIOUS_DAEMON_PROTOCOL_VERSIONS]
    }
    const liveDaemonProtocols = await listLiveDaemonProtocols(
      daemonRuntimeDirFor(servedUserDataPath),
      [protocol.PROTOCOL_VERSION, ...protocol.PREVIOUS_DAEMON_PROTOCOL_VERSIONS]
    ).catch(() => null)
    return { liveDaemonProtocols, daemonProtocol }
  } catch {
    return { liveDaemonProtocols: null }
  }
}

async function readInstalledVersion(directory: string): Promise<string> {
  try {
    return conidiadProfilePreflightResponseSchema.shape.artifactVersion.parse(
      (await readFile(join(directory, CONIDIAD_VERSION_FILENAME), 'utf8')).trim()
    )
  } catch (cause) {
    throw new ConidiadBundledRuntimeError(
      'The installed Conidia artifact version is missing or invalid',
      {
        cause
      }
    )
  }
}
