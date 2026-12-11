import { RuntimeClientError } from './types'

// Errno determines denial; CODEX_SANDBOX only selects wording.
export function runtimeAccessDeniedError(
  error: Error,
  metadataPath?: string
): RuntimeClientError | null {
  const systemCode = 'code' in error ? error.code : undefined
  if (systemCode !== 'EPERM' && systemCode !== 'EACCES') {
    return null
  }
  const codexSandbox = Boolean(process.env.CODEX_SANDBOX)
  const [blocked, target] = metadataPath
    ? [`reading Conidia runtime metadata at ${metadataPath}`, 'read']
    : ['connecting to Conidia', 'connection']
  const message = codexSandbox
    ? `The Codex sandbox blocked this command from ${blocked} (${systemCode}). Conidia may be running normally.`
    : `Permission denied ${blocked} (${systemCode}). Conidia may be running normally; this command's sandbox or OS permissions block the ${target}.`
  const retryStep = codexSandbox
    ? "Retry through Codex's existing escalation when the session permits it; otherwise run the same command from a terminal outside the sandbox."
    : 'Re-run this command outside its sandbox, or as a user allowed to reach the Conidia runtime.'
  return new RuntimeClientError('runtime_access_denied', message, {
    systemCode,
    nextSteps: [
      retryStep,
      "Do not restart Conidia or run 'conidia open'; a restart cannot grant this command access."
    ]
  })
}
