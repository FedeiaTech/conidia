// Remember repeatable deployment refusals per app version; host-fixable settings must be reprobed.

export class ConidiadHostUnsupportedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConidiadHostUnsupportedError'
  }
}

export class ConidiadArtifactsUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConidiadArtifactsUnavailableError'
  }
}

export class ConidiadStdioBridgeUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConidiadStdioBridgeUnavailableError'
  }
}

export const CONIDIAD_TUNNEL_UNAVAILABLE_REASON = 'ssh_tunnel_unavailable'
export const CONIDIAD_WINDOWS_LAUNCH_REFUSED_CODE = 'conidiad_windows_launch_refused'
export const CONIDIAD_WINDOWS_COMMAND_LINE_UNSAFE_CODE = 'conidiad_windows_command_line_unsafe'

export type ConidiadHostUnavailableReason =
  | 'unsupported_host'
  | 'artifacts_unavailable'
  | 'libc_unidentified'
  | 'runtime_self_test'
  | 'runtime_noexec'
  | 'windows_build_unsupported'
  | 'windows_no_extractor'
  | 'security_software'
  | 'native_preflight'
  | typeof CONIDIAD_TUNNEL_UNAVAILABLE_REASON

const UNAVAILABLE_BY_ERROR_NAME: Record<string, ConidiadHostUnavailableReason> = {
  ConidiadHostUnsupportedError: 'unsupported_host',
  ConidiadArtifactsUnavailableError: 'artifacts_unavailable',
  ConidiadRemoteLaunchUnsupportedError: 'unsupported_host',
  UnidentifiedHostLibcError: 'libc_unidentified',
  RemoteNodeRuntimeSelfTestError: 'runtime_self_test',
  RemoteNodeRuntimeNoexecError: 'runtime_noexec',
  RemoteWindowsBuildUnsupportedError: 'windows_build_unsupported',
  RemoteNodeRuntimeNoExtractorError: 'windows_no_extractor',
  RemoteNodeRuntimeSecurityModifiedError: 'security_software',
  ConidiadStdioBridgeUnavailableError: CONIDIAD_TUNNEL_UNAVAILABLE_REASON,
  ConidiadWindowsLaunchRefusedError: 'unsupported_host',
  ConidiadWindowsCommandLineError: 'unsupported_host'
}

// Native preflight, PTY self-test and permanent Windows refusals repeat; transient races do not.
const UNAVAILABLE_BY_DEFERRAL_CODE: Record<string, ConidiadHostUnavailableReason> = {
  conidiad_candidate_preflight_failed: 'native_preflight',
  conidiad_activation_pty_self_test_failed: 'native_preflight',
  [CONIDIAD_WINDOWS_LAUNCH_REFUSED_CODE]: 'unsupported_host',
  [CONIDIAD_WINDOWS_COMMAND_LINE_UNSAFE_CODE]: 'unsupported_host'
}

// Reprobed on every connect, so fixing or upgrading the host needs no new Conidia version.
const FIXABLE_ON_HOST: ReadonlySet<string> = new Set<ConidiadHostUnavailableReason>([
  'runtime_noexec',
  'windows_build_unsupported',
  'windows_no_extractor'
])

export function isConidiadHostUnavailableFixableOnHost(reason: string): boolean {
  return FIXABLE_ON_HOST.has(reason)
}

export function conidiadCandidateLaunchFailureCode(error: unknown): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  return code === CONIDIAD_WINDOWS_LAUNCH_REFUSED_CODE ||
    code === CONIDIAD_WINDOWS_COMMAND_LINE_UNSAFE_CODE
    ? code
    : 'conidiad_candidate_launch_failed'
}

export function classifyConidiadHostUnavailable(failure: unknown): ConidiadHostUnavailableReason | null {
  if (failure instanceof Error) {
    return UNAVAILABLE_BY_ERROR_NAME[failure.name] ?? null
  }
  if (failure && typeof failure === 'object' && 'code' in failure) {
    const code = failure.code
    return typeof code === 'string' ? (UNAVAILABLE_BY_DEFERRAL_CODE[code] ?? null) : null
  }
  return null
}
