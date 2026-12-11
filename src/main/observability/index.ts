// Local diagnostic logs; CONIDIA_DIAGNOSTICS_DISABLED and CI turn them off.

import { createLocalFileSink, type LocalFileSink } from './local-file-sink'
import { getTraceFilePath } from './logs-directory'
import { setActiveSink, startSpan } from './tracer'
import { setSecurePathHardeningReporter } from '../../shared/secure-storage/secure-path-hardening-report'
import { withTimeout } from '../../shared/concurrency/promise-timeout-fallback'

const CI_ENV_VARS = [
  'CI',
  'GITHUB_ACTIONS',
  'GITLAB_CI',
  'CIRCLECI',
  'TRAVIS',
  'BUILDKITE',
  'JENKINS_URL',
  'TEAMCITY_VERSION'
] as const

export type ObservabilityConsent = {
  readonly localFileEnabled: boolean
}

function envOn(name: string): boolean {
  const v = process.env[name]
  if (!v) {
    return false
  }
  const norm = v.trim().toLowerCase()
  return norm === '1' || norm === 'true'
}

function inCI(): boolean {
  return CI_ENV_VARS.some((v) => process.env[v] !== undefined && process.env[v] !== '')
}

export function resolveObservabilityConsent(): ObservabilityConsent {
  return { localFileEnabled: !inCI() && !envOn('CONIDIA_DIAGNOSTICS_DISABLED') }
}

export { getTraceFilePath } from './logs-directory'

const SHUTDOWN_FLUSH_TIMEOUT_MS = 500

let sink: LocalFileSink | null = null

function installLocalSink(filePath: string): void {
  try {
    const localSink = createLocalFileSink({ filePath })
    sink = localSink
    setActiveSink(localSink)
  } catch (error) {
    // Optional diagnostics must not prevent app or host startup.
    console.warn(`[observability] tracing is off: cannot open ${filePath}`, error)
  }
}

/** Override for another process’s trace. */
export function initObservability(options?: { traceFilePath?: string }): void {
  if (!resolveObservabilityConsent().localFileEnabled) {
    return
  }
  installLocalSink(options?.traceFilePath ?? getTraceFilePath())
  installSecurePathHardeningReporter()
}

// Windows GUI builds have no console, so trace ACL hardening failures here.
// Record recovery too, so diagnostics show both entering and leaving degraded state.
function installSecurePathHardeningReporter(): void {
  setSecurePathHardeningReporter((entry) => {
    const span = startSpan('secure-path.windows-acl', {
      attributes: { targetPath: entry.targetPath, stage: entry.stage, detail: entry.detail }
    })
    if (entry.stage === 'recovered') {
      span.end()
      console.info('[secure-path.windows-acl] path hardening recovered', entry)
      return
    }
    span.fail(entry.detail)
    console.warn('[secure-path.windows-acl] failed to restrict path', entry)
  })
}

/** For exits that bypass shutdown. */
export function closeObservabilityOnExit(): void {
  sink?.close()
}

export async function shutdownObservability(): Promise<void> {
  setSecurePathHardeningReporter(null)
  // Stop new tracer writes before closing and flushing the sink.
  setActiveSink(null)
  if (sink) {
    // Keep an orderly quit's in-flight batch; a stalled disk costs quit this long, never a hang.
    await withTimeout(sink.flushAsync(), SHUTDOWN_FLUSH_TIMEOUT_MS, undefined)
    sink?.close()
    sink = null
  }
}
