// Run app-side to keep materializers out of the CLI bundle. Prefer a userData conidiad slot;
// unsupported packaging/runtime/native conditions fall back to Electron with a diagnostic.
import { chmodSync, copyFileSync, existsSync, linkSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { runProcess } from '@conidia/process-host'
import { deleteEnvKeys } from '../../../shared/runtime/install-sibling-require'
import {
  NODE_RUNTIME_ASSETS,
  type ServerTarget
} from '../../../shared/node-runtime/node-runtime-pin'
import {
  CONIDIAD_SERVER_ENTRY_FILENAME,
  CONIDIAD_VERSION_FILENAME,
  conidiadNodeRuntimeRelativePath
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { conidiadStandaloneExecutable } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-executable'
import {
  CONIDIAD_NATIVE_PREFLIGHT_FLAG,
  parseConidiadNativePreflightReport
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-native-preflight-report'
import {
  SERVE_RUNTIME_ELECTRON,
  SERVE_RUNTIME_ENV,
  type ServeRuntimeSelection
} from '../../../shared/remote-runtime/serve-supervisor/conidiad-local-serve-selection'
import { resolveBundledConidiadRuntime } from '../runtime-launch/conidiad-bundled-runtime'
import { detectNativeHostAbi, nativeSlotName } from '../native-runtime/native-host-abi'
import { materializeConidiadArtifact } from '../artifact-slots/conidiad-artifact-materializer'
import { materializeCachedNodeRuntime } from '../../node-runtime/pinned-runtime-materializer'
import {
  copyVerifiedAppImageNodeRuntime,
  type AppImageNodeRuntime
} from '../../node-runtime/appimage-bundled-node-runtime'
import { serveProfileHasSshTargets } from '../profile-state/serve-profile-ssh-targets'
import { errorMessage } from '../../../shared/errors/error-message'

const NATIVE_PREFLIGHT_TIMEOUT_MS = 30_000

export type ServeRuntimeSelectionInput = {
  env: NodeJS.ProcessEnv
  platform: NodeJS.Platform
  userDataPath: string
  templateDirs: readonly string[]
  hostTarget?: () => string
  materializeSlot?: typeof materializeConidiadArtifact
  materializeRuntime?: typeof materializeCachedNodeRuntime
  /** Try the AppImage’s pinned Node before downloading. */
  bundledNodeRuntime?: AppImageNodeRuntime | null
  nativePreflight?: (runtime: string, entry: string) => Promise<string>
  profileHasSshTargets?: (userDataPath: string) => boolean
}

function isServerTarget(value: string): value is ServerTarget {
  return Object.keys(NODE_RUNTIME_ASSETS).includes(value)
}

function electron(reason: string): ServeRuntimeSelection {
  return { kind: 'electron', reason }
}

export async function selectServeRuntime(
  input: ServeRuntimeSelectionInput
): Promise<ServeRuntimeSelection> {
  const requested = input.env[SERVE_RUNTIME_ENV]
  if (requested === SERVE_RUNTIME_ELECTRON) {
    return { kind: 'electron', reason: null }
  }
  if (requested && requested !== 'conidiad') {
    return electron(`${SERVE_RUNTIME_ENV}=${requested} is neither conidiad nor electron`)
  }
  // Default to Electron for SSH targets until conidiad supports them; explicit conidiad selection overrides.
  const sshReason = requested ? null : profileSshReason(input)
  if (sshReason) {
    return electron(sshReason)
  }
  const target = (input.hostTarget ?? (() => nativeSlotName(detectNativeHostAbi())))()
  if (!isServerTarget(target)) {
    return electron(`no conidiad build exists for this host (${target})`)
  }
  const templateDir = input.templateDirs.find((candidate) => existsSync(candidate))
  if (!templateDir) {
    return electron('this Conidia install carries no conidiad template')
  }
  const cacheRoot = join(input.userDataPath, 'conidiad-artifacts')
  let slotDir: string
  let isStandalone = false
  try {
    slotDir = await (input.materializeSlot ?? materializeConidiadArtifact)(target, {
      templateDir,
      cacheRoot
    })
    isStandalone = existsSync(join(slotDir, conidiadStandaloneExecutable(target)))
    if (!isStandalone) {
      await placeSlotRuntime(slotDir, target, cacheRoot, input)
    }
  } catch (error) {
    return electron(`the conidiad slot for ${target} could not be prepared: ${errorMessage(error)}`)
  }
  let runtime: string | null
  if (isStandalone) {
    runtime = join(slotDir, conidiadStandaloneExecutable(target))
  } else {
    try {
      runtime = resolveBundledConidiadRuntime(slotDir)
    } catch (error) {
      return electron(`the conidiad slot is incomplete: ${errorMessage(error)}`)
    }
  }
  if (!runtime) {
    return electron('the conidiad slot names no pinned runtime')
  }
  const entry = isStandalone ? '' : join(slotDir, CONIDIAD_SERVER_ENTRY_FILENAME)
  const report = parseConidiadNativePreflightReport(
    await (input.nativePreflight ?? runNativePreflight)(runtime, entry).catch(() => '')
  )
  if (!report) {
    return electron('conidiad did not answer its native preflight')
  }
  if (report.status === 'blocked' || report.status === 'degraded') {
    return electron(
      `conidiad cannot run terminals here (${report.status}: ${report.reason ?? 'unknown'})`
    )
  }
  return {
    kind: 'conidiad',
    runtime,
    entry,
    version: readFileSync(join(slotDir, CONIDIAD_VERSION_FILENAME), 'utf8').trim()
  }
}

function profileSshReason(input: ServeRuntimeSelectionInput): string | null {
  try {
    return (input.profileHasSshTargets ?? serveProfileHasSshTargets)(input.userDataPath)
      ? 'this profile has SSH targets, which conidiad cannot serve yet'
      : null
  } catch (error) {
    // Unknown/old-schema profiles may contain saved SSH targets; preserve Electron reachability.
    return `could not tell whether this profile has SSH targets, which conidiad cannot serve yet (${errorMessage(error)})`
  }
}

async function placeSlotRuntime(
  slotDir: string,
  target: ServerTarget,
  cacheRoot: string,
  {
    materializeRuntime = materializeCachedNodeRuntime,
    bundledNodeRuntime
  }: Pick<ServeRuntimeSelectionInput, 'materializeRuntime' | 'bundledNodeRuntime'>
): Promise<void> {
  const destination = join(
    slotDir,
    ...conidiadNodeRuntimeRelativePath(target, NODE_RUNTIME_ASSETS[target].executableSha256)
  )
  if (existsSync(destination)) {
    return
  }
  if (bundledNodeRuntime?.target === target) {
    try {
      await copyVerifiedAppImageNodeRuntime(bundledNodeRuntime, destination)
      return
    } catch (error) {
      console.error(`conidia serve: not using the bundled Node (${errorMessage(error)})`)
    }
  }
  const cached = await materializeRuntime(target, cacheRoot, { fetcher: fetch })
  mkdirSync(dirname(destination), { recursive: true })
  try {
    linkSync(cached, destination)
  } catch {
    copyFileSync(cached, destination)
    chmodSync(destination, 0o755)
  }
}

async function runNativePreflight(runtime: string, entry: string): Promise<string> {
  const env = entry ? undefined : { ...process.env }
  if (env) {
    deleteEnvKeys(env, ['BUN_BE_BUN', 'BUN_OPTIONS'])
  }
  const result = await runProcess({
    program: runtime,
    args: entry ? [entry, CONIDIAD_NATIVE_PREFLIGHT_FLAG] : [CONIDIAD_NATIVE_PREFLIGHT_FLAG],
    ...(env ? { env } : {}),
    timeoutMs: NATIVE_PREFLIGHT_TIMEOUT_MS
  })
  return result.stdout
}
