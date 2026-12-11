/** Files the standalone server and its `conidia serve --supervise` parent exchange across a cutover. */
import { join } from 'node:path'
import type { ConidiadHealth } from '../conidiad-distribution/conidiad-health-types'

export const CONIDIAD_REMOTE_DIRNAME = '.conidia-remote'
export const CONIDIAD_PENDING_ACTIVATION_FILENAME = 'conidiad-pending-activation.json'
export const CONIDIAD_UPDATE_NOTICE_FILENAME = 'conidiad-update-notice.json'

/** Version-stable slot files; a newer tarball's full manifest is unknown to an older supervisor. */
export const CONIDIAD_TARBALL_CORE_ARTIFACTS: readonly string[] = [
  'conidiad.js',
  'conidiad-server.js',
  'out/cli/index.js',
  'out/package.json',
  'daemon-entry.js',
  '.version',
  '.runtime-node'
]

type ConidiadServerTarballIdentity = { appVersion: string; conidiadVersion: string; target: string }

/** Standalone Bun carries no pinned Node, so it never takes the supervised update path. */
export type ConidiadServerTarballManifest =
  | (ConidiadServerTarballIdentity & { runtime: 'node'; nodeVersion: string })
  | (ConidiadServerTarballIdentity & { runtime: 'standalone-bun' })

export type ConidiadPendingActivationIntent = {
  schemaVersion: 1
  candidateVersion: string
  candidateAppVersion: string
  buildHash: string
  fromVersion: string
  requestedAt: string
  incumbentPid: number
}

/** Left by the supervisor for whichever server runs next, so a client waiting on `targetVersion` learns it failed. */
export type ConidiadUpdateFailureNotice = {
  schemaVersion: 1
  failurePhase: 'install'
  targetVersion: string
  message: string
  failedAt: string
}

export function conidiadPendingActivationPath(userDataPath: string): string {
  return join(userDataPath, CONIDIAD_REMOTE_DIRNAME, CONIDIAD_PENDING_ACTIVATION_FILENAME)
}

export function conidiadUpdateNoticePath(userDataPath: string): string {
  return join(userDataPath, CONIDIAD_REMOTE_DIRNAME, CONIDIAD_UPDATE_NOTICE_FILENAME)
}

/** Parses the tarball's `VERSION` file; null means it is not one this build understands. */
export function parseConidiadServerTarballManifest(raw: string): ConidiadServerTarballManifest | null {
  const fields = new Map<string, string>()
  for (const line of raw.split(/\r?\n/u)) {
    const match = /^(\S+)\s+(\S.*)$/u.exec(line.trim())
    if (match) {
      // A repeated key is ambiguous about which build this is.
      if (fields.has(match[1])) {
        return null
      }
      fields.set(match[1], match[2].trim())
    }
  }
  const appVersion = fields.get('conidia')
  const conidiadVersion = fields.get('conidiad')
  const target = fields.get('target')
  const nodeVersion = fields.get('node')
  const runtime = fields.get('runtime')
  if (!appVersion || !conidiadVersion || !target) {
    return null
  }
  if (runtime === undefined && nodeVersion) {
    return { runtime: 'node', appVersion, conidiadVersion, target, nodeVersion }
  }
  return runtime === 'standalone-bun' && nodeVersion === undefined
    ? { runtime, appVersion, conidiadVersion, target }
    : null
}

function parseRecord(raw: string): Map<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? new Map(Object.entries(parsed))
      : null
  } catch {
    return null
  }
}

function text(fields: Map<string, unknown>, key: string, pattern = /\S/u): string | null {
  const value = fields.get(key)
  return typeof value === 'string' && pattern.test(value) ? value : null
}

export function parseConidiadPendingActivationIntent(
  raw: string
): ConidiadPendingActivationIntent | null {
  const fields = parseRecord(raw)
  if (!fields || fields.get('schemaVersion') !== 1) {
    return null
  }
  const candidateVersion = text(fields, 'candidateVersion', /^\d+\.\d+\.\d+\+[a-f0-9]{12}$/u)
  const candidateAppVersion = text(fields, 'candidateAppVersion')
  const buildHash = text(fields, 'buildHash', /^[a-f0-9]{16}$/u)
  const fromVersion = text(fields, 'fromVersion')
  const requestedAt = text(fields, 'requestedAt')
  const incumbentPid = fields.get('incumbentPid')
  if (
    !candidateVersion ||
    !candidateAppVersion ||
    !buildHash ||
    !fromVersion ||
    !requestedAt ||
    typeof incumbentPid !== 'number' ||
    !Number.isSafeInteger(incumbentPid) ||
    incumbentPid <= 0
  ) {
    return null
  }
  return {
    schemaVersion: 1,
    candidateVersion,
    candidateAppVersion,
    buildHash,
    fromVersion,
    requestedAt,
    incumbentPid
  }
}

/** Set on a foreground server child whose supervisor holds its IPC channel: losing it stops the child. */
export const CONIDIA_SERVE_SUPERVISOR_IPC_ENV = 'CONIDIA_SERVE_SUPERVISOR_IPC'
/** Names the cutover a candidate belongs to; it serves nothing until that cutover commits. */
export const CONIDIA_SERVE_CANDIDATE_TXN_ENV = 'CONIDIA_SERVE_CANDIDATE_TXN'
export const CONIDIAD_SUPERVISOR_IPC_VERSION = '1'
const SUPERVISOR_MESSAGE_TYPE = 'conidia:serve-supervisor'

/** What this build's preflight declares about itself as an update candidate. */
export const CONIDIAD_CANDIDATE_COMMIT_PROOF = {
  supervisorIpc: CONIDIAD_SUPERVISOR_IPC_VERSION,
  heldIngress: true
} as const

/** False for a build that would serve, or take agent work, before its cutover commits. */
export function conidiadCandidateAwaitsCommit(
  proof: { supervisorIpc: string; heldIngress: boolean } | undefined
): boolean {
  return proof?.supervisorIpc === CONIDIAD_SUPERVISOR_IPC_VERSION && proof.heldIngress
}

/** What a bound candidate proves privately to its supervisor before any client can see it. */
export type ConidiadCandidateBound = {
  pid: number
  runtimeId: string
  boundEndpoint: string | null
  health: ConidiadHealth
}

/** `arm` lets the candidate take the profile, `bound` reports it, `commit` lets it serve. */
export type ConidiadSupervisorMessage = { type: typeof SUPERVISOR_MESSAGE_TYPE; txn: string } & (
  | { kind: 'arm' | 'commit' }
  | { kind: 'bound'; bound: ConidiadCandidateBound }
)

export function conidiadSupervisorMessage(
  txn: string,
  body: { kind: 'arm' | 'commit' } | { kind: 'bound'; bound: ConidiadCandidateBound }
): ConidiadSupervisorMessage {
  return { type: SUPERVISOR_MESSAGE_TYPE, txn, ...body }
}

/** Null for anything not addressed to this cutover, so a stale or foreign message cannot advance it. */
export function parseConidiadSupervisorMessage(
  value: unknown,
  txn: string
): ConidiadSupervisorMessage | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const fields = new Map<string, unknown>(Object.entries(value))
  if (fields.get('type') !== SUPERVISOR_MESSAGE_TYPE || fields.get('txn') !== txn) {
    return null
  }
  const kind = fields.get('kind')
  if (kind === 'arm' || kind === 'commit') {
    return conidiadSupervisorMessage(txn, { kind })
  }
  const bound = fields.get('bound')
  if (kind !== 'bound' || typeof bound !== 'object' || bound === null) {
    return null
  }
  const {
    pid,
    runtimeId,
    boundEndpoint,
    health
  }: Partial<Record<keyof ConidiadCandidateBound, unknown>> = bound
  if (
    typeof pid !== 'number' ||
    typeof runtimeId !== 'string' ||
    (boundEndpoint !== null && typeof boundEndpoint !== 'string') ||
    typeof health !== 'object' ||
    health === null
  ) {
    return null
  }
  return conidiadSupervisorMessage(txn, {
    kind: 'bound',
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: evaluateConidiadActivation validates every health field it trusts before a commit.
    bound: { pid, runtimeId, boundEndpoint, health: health as ConidiadHealth }
  })
}
