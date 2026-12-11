// Build scripts load this file as raw .ts under Node, so it imports nothing but zod.
import { z } from 'zod'

export const CONIDIAD_PROFILE_PREFLIGHT_FLAG = '--conidiad-profile-state-preflight'
export const CONIDIAD_STARTUP_PREFLIGHT_FLAG = '--conidiad-startup-preflight'
/** Asks a profile preflight to record the slot's startup qualification; a build that predates it ignores the variable. */
export const CONIDIAD_RECORD_STARTUP_QUALIFICATION_ENV = 'CONIDIAD_RECORD_STARTUP_QUALIFICATION'
export const CONIDIAD_PROFILE_PREFLIGHT_TIMEOUT_MS = 90_000
// Server startup follows the disposable native/SQLite probe on every bundled launch.
export const CONIDIAD_STARTUP_READINESS_TIMEOUT_MS = CONIDIAD_PROFILE_PREFLIGHT_TIMEOUT_MS + 90_000

export const CONIDIAD_PREFLIGHT_RUNTIMES = ['node', 'bun'] as const

/** The runtime the caller launched; the candidate must prove it ran under exactly this one. */
export type ConidiadPreflightRuntimeIdentity = {
  runtime: (typeof CONIDIAD_PREFLIGHT_RUNTIMES)[number]
  runtimeVersion: string
}

export const conidiadProfilePreflightResponseSchema = z.object({
  type: z.literal('conidia_profile_state_ready'),
  nonce: z.string().uuid(),
  runtime: z.enum(CONIDIAD_PREFLIGHT_RUNTIMES),
  runtimeVersion: z.string().min(1),
  artifactVersion: z.string().regex(/^\d+\.\d+\.\d+\+[a-f0-9]{12}$/),
  sqliteVersion: z.string().min(1),
  revision: z.number().int().positive(),
  /** Daemon generations alive under the served data root, when asked; null when unverifiable. */
  liveDaemonProtocols: z.array(z.number().int().positive()).nullable().optional(),
  /** Candidate daemon protocol facts so older updaters can check live daemon compatibility. */
  daemonProtocol: z
    .object({
      protocolVersion: z.number().int().positive(),
      previousProtocolVersions: z.array(z.number().int().positive())
    })
    .optional(),
  /** Declared from the build's own code: it waits for its supervisor's commit and takes no agent work before it. */
  candidateCommit: z
    .object({ supervisorIpc: z.string().min(1), heldIngress: z.boolean() })
    .optional(),
  /** This run recorded the slot's startup qualification for its next launch. */
  startupQualified: z.boolean().optional()
})

export type ConidiadProfilePreflightResponse = z.infer<typeof conidiadProfilePreflightResponseSchema>

/** A fresh challenge prevents stale or unrelated output from admitting a candidate. */
export function parseConidiadProfilePreflight(
  output: string,
  nonce: string,
  expected: ConidiadPreflightRuntimeIdentity | readonly ConidiadPreflightRuntimeIdentity[],
  artifactVersion?: string
): ConidiadProfilePreflightResponse {
  const response = conidiadProfilePreflightResponseSchema.parse(JSON.parse(output.trim()))
  const expectedList = Array.isArray(expected) ? expected : [expected]
  const runtimeMatches = expectedList.some(
    (candidate) =>
      response.runtime === candidate.runtime &&
      (candidate.runtimeVersion === '*' || response.runtimeVersion === candidate.runtimeVersion)
  )
  if (
    response.nonce !== nonce ||
    !runtimeMatches ||
    (artifactVersion !== undefined && response.artifactVersion !== artifactVersion)
  ) {
    throw new Error('Profile preflight did not run under the expected candidate runtime')
  }
  return response
}
