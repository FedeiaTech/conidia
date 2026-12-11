/** Chooses what a supervised standalone server boots. A committed slot never falls through to the base tarball unproven. */
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import {
  compareAppVersions,
  isValidAppVersion
} from '../../../../shared/app-lifecycle/identity/app-version'
import { CONIDIAD_SERVER_ENTRY_FILENAME } from '../../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import type { ServeRuntimeSelection } from '../../../../shared/remote-runtime/serve-supervisor/conidiad-local-serve-selection'
import {
  CONIDIAD_TARBALL_CORE_ARTIFACTS,
  parseConidiadServerTarballManifest,
  type ConidiadServerTarballManifest
} from '../../../../shared/remote-runtime/serve-supervisor/conidiad-supervised-update-handoff'
import type { ConidiadActivationRecord } from '../../../../main/managed-server/activation/conidiad-activation-record'
import type { ConidiadHostTransport } from '../../../../main/managed-server/install/conidiad-host-transport'
import {
  computeRemoteInstallDir,
  createLocalConidiadHostTransport,
  getRemoteHostPlatform,
  isRemoteInstallComplete,
  CONIDIAD_INSTALL_MODEL,
  readConidiadActivationRecordStrict,
  readRemoteConidiadBuildHash,
  recoverInterruptedConidiadActivation,
  rollBackUnchangedConidiadActivation
} from '../../../../main/managed-server/conidiad-serve-update-runtime'
import type { RemoteHostPlatform } from '../../../../main/ssh/remote-host/ssh-remote-platform'
import { errorMessage } from '../../../../shared/errors/error-message'
import { isFile, pinnedNodeRuntime } from './serve-conidiad-pinned-runtime'
import {
  rememberSupervisorFenceTokens,
  supervisedConidiadRecoveryOptions,
  supervisedConidiadSlotOptions
} from './serve-conidiad-recovery-options'

export type ResolvedActiveConidiadSlot = Extract<ServeRuntimeSelection, { kind: 'conidiad' }> & {
  slotDir: string
  nodeSha256: string
  appVersion: string
}

export type SupervisedConidiadBootBlocked = {
  kind: 'blocked'
  code: string
  /** The slot the record names as active, when one could be read. */
  slot: string | null
  /** Another run or a later attempt may clear it; otherwise an operator must. */
  retry: boolean
  diagnostic: string
}

export type SupervisedConidiadBoot =
  | {
      kind: 'base'
      reason:
        | 'not-node-tarball'
        | 'standalone-bun'
        | 'no-active-slot'
        | 'newer-base'
        | 'rolled-back'
    }
  | { kind: 'active'; slot: ResolvedActiveConidiadSlot }
  | SupervisedConidiadBootBlocked

type BootOptions = {
  appRoot: string
  userDataPath: string
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  log?: (line: string) => void
}

type NodeTarball = Extract<ConidiadServerTarballManifest, { runtime: 'node' }>

export async function readBaseTarballManifest(
  appRoot: string
): Promise<ConidiadServerTarballManifest | null> {
  try {
    const [raw] = await Promise.all([
      readFile(join(appRoot, 'VERSION'), 'utf8'),
      stat(join(appRoot, 'bin', 'conidia-ide'))
    ])
    return parseConidiadServerTarballManifest(raw)
  } catch {
    return null
  }
}

/** Null names what is missing through `onMissing`; a slot is usable only with its pinned Node. */
async function resolveSlot(
  options: BootOptions,
  version: string,
  appVersion: string,
  onMissing: (what: string) => void
): Promise<ResolvedActiveConidiadSlot | null> {
  const slotDir = computeRemoteInstallDir(CONIDIAD_INSTALL_MODEL, options.userDataPath, version)
  const complete = await isRemoteInstallComplete(
    options.conn,
    { ...CONIDIAD_INSTALL_MODEL, requiredArtifacts: () => [...CONIDIAD_TARBALL_CORE_ARTIFACTS] },
    slotDir,
    options.host
  )
  if (!complete) {
    onMissing('a required slot file')
    return null
  }
  const pinned = await pinnedNodeRuntime(options, slotDir)
  if (!pinned) {
    onMissing('its pinned Node runtime')
    return null
  }
  const { runtime, nodeSha256 } = pinned
  return {
    kind: 'conidiad',
    runtime,
    entry: join(slotDir, CONIDIAD_SERVER_ENTRY_FILENAME),
    version,
    slotDir,
    nodeSha256,
    appVersion
  }
}

/** Reconciles a journal or fence before anything reads the record; only an undo to the base hashes it. */
async function recoverInterruptedActivation(
  options: BootOptions,
  base: NodeTarball
): Promise<SupervisedConidiadBootBlocked | null> {
  const baseDir = join(options.appRoot, 'conidiad')
  const recovery = await recoverInterruptedConidiadActivation({
    ...supervisedConidiadRecoveryOptions(options),
    fallbackIncumbent: async () => ({
      version: base.conidiadVersion,
      remoteDir: baseDir,
      buildHash: await readRemoteConidiadBuildHash(options, baseDir)
    })
  })
  if (recovery.outcome === 'none') {
    return null
  }
  if (recovery.outcome === 'recovered') {
    options.log?.(
      `[serve] Reconciled an interrupted server update (${recovery.resolution}, active ${recovery.activeVersion ?? 'base tarball'}).`
    )
    return null
  }
  return {
    kind: 'blocked',
    code: recovery.code,
    slot: null,
    retry: recovery.outcome === 'pending',
    diagnostic: `An interrupted server update is not reconciled (${recovery.code}): ${recovery.reason}`
  }
}

async function rollBackUnusableSlot(
  options: BootOptions,
  base: NodeTarball,
  record: ConidiadActivationRecord,
  missing: string
): Promise<SupervisedConidiadBoot> {
  const active = record.active ?? ''
  let predecessor: ResolvedActiveConidiadSlot | null = null
  const result = await rollBackUnchangedConidiadActivation(supervisedConidiadSlotOptions(options), {
    activeVersion: active,
    provePredecessor: async (current) => {
      if (current.previous) {
        let lacks = ''
        predecessor = await resolveSlot(
          options,
          current.previous,
          current.previousAppVersion ?? base.appVersion,
          (what) => (lacks = what)
        )
        return predecessor
          ? { runtimeDir: predecessor.slotDir }
          : { refusal: `The previous slot ${current.previous} is missing ${lacks}.` }
      }
      const baseDir = join(options.appRoot, 'conidiad')
      const recorded = current.previousBase
      if (!recorded) {
        return { refusal: 'The record does not identify the base build this update replaced.' }
      }
      if (
        recorded.conidiadVersion !== base.conidiadVersion ||
        recorded.buildHash !== (await readRemoteConidiadBuildHash(options, baseDir))
      ) {
        return {
          refusal: `The base tarball is no longer the ${recorded.conidiadVersion} build this update replaced.`
        }
      }
      // The launcher hash proves identity, not that the build can still run.
      const present = await Promise.all([
        ...CONIDIAD_TARBALL_CORE_ARTIFACTS.map((artifact) => isFile(join(baseDir, artifact))),
        pinnedNodeRuntime(options, baseDir).then((runtime) => runtime !== null)
      ])
      return present.every(Boolean)
        ? { runtimeDir: baseDir }
        : { refusal: 'The base tarball is missing a file or the pinned Node it needs to run.' }
    }
  })
  if (result.outcome === 'refused') {
    return {
      kind: 'blocked',
      code: result.code,
      slot: active,
      retry: result.retry,
      diagnostic:
        `Active server slot ${active} is missing ${missing} and was not rolled back ` +
        `(${result.code}): ${result.reason} The activation record` +
        `${record.snapshot ? ` and snapshot ${record.snapshot.dirName}` : ''} were left unchanged.`
    }
  }
  options.log?.(
    `[serve] Active server slot ${active} is missing ${missing}; profile state is unchanged, so rolled back to ${result.record.active ?? 'the base tarball'}.`
  )
  return predecessor
    ? { kind: 'active', slot: predecessor }
    : { kind: 'base', reason: 'rolled-back' }
}

export async function selectSupervisedConidiadBoot(
  options: BootOptions
): Promise<SupervisedConidiadBoot> {
  rememberSupervisorFenceTokens(options.userDataPath)
  const base = await readBaseTarballManifest(options.appRoot)
  if (base?.runtime !== 'node') {
    return { kind: 'base', reason: base ? 'standalone-bun' : 'not-node-tarball' }
  }
  let record: ConidiadActivationRecord
  const target = { conn: options.conn, host: options.host, remoteHome: options.userDataPath }
  try {
    // Checked first: recovery reads the record leniently and may commit over damage.
    await readConidiadActivationRecordStrict(target)
    const interrupted = await recoverInterruptedActivation(options, base)
    if (interrupted) {
      return interrupted
    }
    record = await readConidiadActivationRecordStrict(target)
  } catch (error) {
    return {
      kind: 'blocked',
      code: 'conidiad_boot_record_unreadable',
      slot: null,
      retry: false,
      diagnostic:
        `The server's activation state could not be read, so nothing was started and no slot was chosen: ${errorMessage(error)} ` +
        'The record, slots and snapshots were left unchanged; repair or remove the record to recover.'
    }
  }
  if (!record.active) {
    return { kind: 'base', reason: 'no-active-slot' }
  }
  const activeApp = record.activeAppVersion
  // Only a provably newer manual tarball outranks a committed slot.
  if (
    activeApp &&
    isValidAppVersion(activeApp) &&
    isValidAppVersion(base.appVersion) &&
    compareAppVersions(activeApp, base.appVersion) < 0
  ) {
    options.log?.(
      `[serve] Base tarball ${base.appVersion} is newer than active slot ${activeApp}; booting the base tarball.`
    )
    return { kind: 'base', reason: 'newer-base' }
  }
  let missing = ''
  const slot = await resolveSlot(
    options,
    record.active,
    activeApp ?? base.appVersion,
    (what) => (missing = what)
  )
  return slot ? { kind: 'active', slot } : rollBackUnusableSlot(options, base, record, missing)
}

/** Updates are supervised on Linux x64/arm64 only; everything else boots as it always has. */
export function selectThisSupervisedConidiadBoot(
  appRoot: string,
  userDataPath: string,
  log: (line: string) => void = (line) => process.stderr.write(`${line}\n`)
): Promise<SupervisedConidiadBoot> {
  if (process.platform !== 'linux' || (process.arch !== 'x64' && process.arch !== 'arm64')) {
    return Promise.resolve({ kind: 'base', reason: 'not-node-tarball' })
  }
  return selectSupervisedConidiadBoot({
    appRoot,
    userDataPath,
    conn: createLocalConidiadHostTransport(),
    host: getRemoteHostPlatform(`linux-${process.arch}`),
    log
  })
}
