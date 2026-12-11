/** Activate under a durable host fence/journal only after candidate readiness. Recover the incumbent only with safe profile state; retain changed state/snapshot for explicit recovery. */
import { logConidiadActivationOutcome } from '../activation/conidiad-activation-outcome-log'
import { join } from 'node:path'
import type { ConidiadHostTransport } from './conidiad-host-transport'
import type { ConidiadUpdateForce } from '../activation/conidiad-update-plan'
import { CONIDIAD_INSTALL_MODEL } from './remote-install-model'
import { computeRemoteInstallDir, readLocalFullVersion } from './remote-versioned-install'
import { readConidiadActivationRecord } from '../activation/conidiad-activation-record-store'
import type { ConidiadActivationRecord } from '../activation/conidiad-activation-record'
import type { ConidiadActivationVerdict } from '../activation/conidiad-activation-gate'
import type { ConidiadTerminalCensus } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-terminal-census'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { installConidiadBundle } from './conidiad-remote-install'
import type { InstallLockWait } from './remote-install-lock'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { CONIDIAD_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-profile-preflight'
import { materializeConidiadArtifact } from '../../conidiad/artifact-slots/conidiad-artifact-materializer'
import { readConidiadBundleTarget } from './conidiad-deployment-target'
import { resolveConidiadRuntimeTarget } from '../lifecycle/conidiad-runtime-target'
import {
  conidiadNodeRuntimeInstallOptions,
  type NodeRuntimeDownloadBudget
} from './conidiad-node-runtime-install-options'
import {
  conidiadActivationFenceExists,
  resolveConidiadActivationReadinessTimeout,
  withConidiadActivationLock
} from '../activation/conidiad-activation-lock'
import { activateInstalledConidiad } from '../activation/conidiad-installed-activation'
import { conidiadActivationFenceRefusal } from '../activation/conidiad-activation-fence-hold'

export type ConidiadDeployOptions = {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  /** An already assembled bundle; otherwise materialize the packaged template for this host. */
  localConidiadDir?: string
  /** The bundle's runtime target; read from `localConidiadDir` or probed when absent. */
  target?: NodeRuntimeTarget
  /** Where the pinned runtime archive is cached; defaults beside the conidiad artifact cache. */
  runtimeCacheRoot?: string
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  /** Caller supplies a protocol-aware census; unanswered host evidence must never become zero live terminals. */
  census: ConidiadTerminalCensus
  /** Bind census to its incumbent record; a changed locked record makes earlier counts unverifiable. */
  censusRecord?: ConidiadActivationRecord
  /** WSL only: the record and fence this connect read moments ago; skips the same pre-upload reads. */
  preRead?: { record: ConidiadActivationRecord; fenceOpen: boolean }
  /** WSL only: a same-version deploy skips its fence; the caller's wake re-checks under its own. */
  sameVersionFencedByCaller?: boolean
  /** Recount under fence just before stopping the same incumbent; uploads may outdate initial counts and failures stay unverifiable. */
  recountCensus: () => Promise<ConidiadTerminalCensus>
  /** Best-effort reopen when incumbent keeps serving; admission also expires server-side. */
  releaseIncumbentAdmission: () => Promise<void>
  force?: ConidiadUpdateForce
  /** The Conidia app version activating, recorded so an older client never downgrades the host. */
  appVersion?: string
  /** Reapply version policy under lock because peer activation/stop may land during upload. */
  admitRecord?: (record: ConidiadActivationRecord, candidateVersion: string) => string | null
  readinessTimeoutMs?: number
  /** WSL only; SSH hosts always re-hash the runtime (see `installConidiadBundle`). */
  recordedNodeRuntimeProbe?: boolean
  /** WSL only: bounded Node runtime downloads; SSH keeps the default timing. */
  nodeRuntimeDownload?: NodeRuntimeDownloadBudget
  /** WSL only: the host is a distro on this machine (see `installConidiadBundle`). */
  localWslHost?: boolean
  /** Another install holds this version's lock; lets the UI say what the connect waits for. */
  onInstallLockWait?: (wait: InstallLockWait | null) => void
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type ConidiadDeployResult =
  | { outcome: 'installed-and-activated'; fullVersion: string; verdict: ConidiadActivationVerdict }
  | { outcome: 'already-active'; fullVersion: string }
  | {
      outcome: 'installed-not-activated'
      fullVersion: string
      code: string
      reason: string
      /** The candidate's own preflight or launch check failed; a deferral never sets this. */
      startCheckFailed?: true
      /** This deploy uploaded the slot rather than finding it already installed. */
      freshlyInstalled?: true
      /** Full force may pass this uncounted-census deferral once the candidate proves no daemon. */
      forceable?: true
    }

export async function deployConidiad(
  input: ConidiadDeployOptions,
  retryClearedFence = true
): Promise<ConidiadDeployResult> {
  const target =
    input.target ??
    (input.localConidiadDir
      ? readConidiadBundleTarget(input.localConidiadDir)
      : await resolveConidiadRuntimeTarget(input))
  const runtimeCacheRoot =
    input.runtimeCacheRoot ?? join(getAppEnvironment().getPath('userData'), 'conidiad-artifacts')
  const options = {
    ...input,
    target,
    readinessTimeoutMs: resolveConidiadActivationReadinessTimeout(
      input.readinessTimeoutMs,
      CONIDIAD_STARTUP_READINESS_TIMEOUT_MS
    ),
    ...conidiadNodeRuntimeInstallOptions(target, runtimeCacheRoot, input),
    localConidiadDir:
      input.localConidiadDir ?? (await materializeConidiadArtifact(target, { signal: input.signal }))
  }
  const fullVersion = readLocalFullVersion(options.localConidiadDir)
  const remoteDir = computeRemoteInstallDir(CONIDIAD_INSTALL_MODEL, options.remoteHome, fullVersion)
  const held = async (): Promise<ConidiadDeployResult> => {
    const { cleared, ...refusal } = await conidiadActivationFenceRefusal(options, 'update')
    // Retry one cleared abandoned fence; repeated abandonment must surface to the caller.
    if (cleared && retryClearedFence) {
      return deployConidiad(
        {
          ...input,
          preRead: undefined,
          sameVersionFencedByCaller: undefined,
          target,
          localConidiadDir: options.localConidiadDir
        },
        false
      )
    }
    return { outcome: 'installed-not-activated', fullVersion, ...refusal }
  }
  // Refuse before upload, then re-read both admission inputs under fence.
  const preUploadRecord = options.preRead?.record ?? (await readConidiadActivationRecord(options))
  const censusRecord = options.censusRecord ?? preUploadRecord
  // An unanswered probe only skips this shortcut; lock acquisition still arbitrates.
  if (
    !options.preRead?.fenceOpen &&
    (await conidiadActivationFenceExists(options).catch(() => false))
  ) {
    return held()
  }

  const installed = await installConidiadBundle(options, fullVersion, remoteDir)
  if (options.sameVersionFencedByCaller && preUploadRecord.active === fullVersion) {
    return { outcome: 'already-active', fullVersion }
  }

  const result = await logConidiadActivationOutcome(
    `update to ${fullVersion}`,
    () =>
      withConidiadActivationLock(
        options,
        (lock) =>
          activateInstalledConidiad({ ...options, censusRecord }, fullVersion, remoteDir, lock),
        held
      ),
    ['installed-and-activated', 'already-active']
  )
  return installed === 'uploaded' && result.outcome === 'installed-not-activated'
    ? { ...result, freshlyInstalled: true }
    : result
}
