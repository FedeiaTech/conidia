import '../memory/host-malloc-tunables-claim'
import '../ipc/pty/host-env/inherited-conidia-identity-claim'
import '../layout-owner/server-layout-owner-claim'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'
import {
  CONIDIAD_VERSION,
  CONIDIAD_VERSION_FILENAME
} from '../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { installSiblingDir } from '../../shared/runtime/install-sibling-require'
import { main } from './serve-startup/conidiad-command-startup'
import { resolveConidiadExitCode } from './serve-startup/conidiad-exit-code'
import { reserveServeStdoutForReadiness } from '../server/serve-stdout-boundary'
import { runConidiadNativePreflightVerdict } from './native-runtime/conidiad-native-preflight'
import {
  CONIDIAD_PROFILE_PREFLIGHT_FLAG,
  CONIDIAD_STARTUP_PREFLIGHT_FLAG
} from '../../shared/remote-runtime/conidiad-distribution/conidiad-profile-preflight'
import { onNodePtyLoadFailure } from '../providers/pty/node-pty-load-failure'
import {
  confirmBundledConidiadStartupQualified,
  discardBundledConidiadStartupQualification,
  forgetBundledConidiadStartupQualification,
  preflightBundledConidiadStartup,
  runConidiadProfilePreflight
} from './runtime-launch/conidiad-profile-preflight'
import { assertConidiadServerRuntime } from './runtime-launch/conidiad-bundled-runtime'
import {
  formatConidiadNativePreflightReport,
  CONIDIAD_NATIVE_PREFLIGHT_FLAG
} from '../../shared/remote-runtime/conidiad-distribution/conidiad-native-preflight-report'
import {
  CONIDIAD_CANCEL_MANAGED_STOP_FLAG,
  CONIDIAD_COMPLETE_MANAGED_STOP_FLAG
} from '../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import {
  CONIDIAD_WINDOWS_BREAKAWAY_CONTRACT,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG
} from '../../shared/remote-runtime/conidiad-lifecycle/windows-breakaway-launch'
import { runWindowsBreakawayLaunchIfRequested } from './runtime-launch/windows-breakaway-launcher'
import { parseArgs } from './serve-startup/conidiad-command-arguments'
import { CONIDIAD_RECLAIM_STALE_LOCK_FLAG } from '../../shared/remote-runtime/conidiad-lifecycle/conidiad-stale-lock-reclaim'
import { installFatalSignalListenerGuard } from '../crash-reporting/fatal-signal-listener-guard'
import { resolveRustPtyHostBinary } from '../pty/rust-pty-host/rust-pty-binary-path'
import { CONIDIAD_STARTUP_FAILURE_PREFIX } from '../../shared/remote-runtime/conidiad-lifecycle/conidiad-startup-failure'

// A fatal V8 trap must crash, never spin on a JS fault-signal listener.
installFatalSignalListenerGuard()

function failStartup(error: unknown): void {
  console.error(CONIDIAD_STARTUP_FAILURE_PREFIX, error)
  // Distinguish configuration refusals so supervisors cannot restart-spin on them.
  process.exit(resolveConidiadExitCode(error))
}

// A resolved plain-Node module graph proves the build guard; skip probes, ports and data-root locks.
if (process.argv.includes('--conidiad-smoke-load-check')) {
  // Activation loads lazily at startup; load it here so the guard still covers its graph.
  void import('../backend/core-runtime-activation').then(() => process.exit(0), failStartup)
} else if (process.argv[2] === '--conidiad-structured-provider-load-check') {
  // One-shot launch and stop commands must skip server startup and preflights.
  void import('./native-runtime/conidiad-structured-provider-smoke')
    .then(({ smokeLoadConidiadStructuredProviders }) => smokeLoadConidiadStructuredProviders())
    .then(() => process.exit(0))
    .catch(failStartup)
} else if (process.argv[2] === WINDOWS_BREAKAWAY_LAUNCH_FLAG) {
  runWindowsBreakawayLaunchIfRequested(CONIDIAD_WINDOWS_BREAKAWAY_CONTRACT, process.argv)
} else if (
  process.argv[2] === CONIDIAD_COMPLETE_MANAGED_STOP_FLAG ||
  process.argv[2] === CONIDIAD_CANCEL_MANAGED_STOP_FLAG
) {
  void import('./host-lifecycle/managed-stop/conidiad-managed-stop-command').then(
    ({ runConidiadManagedStopCommandAndExit }) =>
      runConidiadManagedStopCommandAndExit(process.argv.slice(2))
  )
} else if (process.argv[2] === CONIDIAD_RECLAIM_STALE_LOCK_FLAG) {
  void import('./instance-lock/conidiad-stale-lock-reclaim').then(
    ({ runConidiadStaleLockReclaimCommandAndExit }) =>
      runConidiadStaleLockReclaimCommandAndExit(process.argv.slice(2))
  )
} else {
  startConidiadProcess()
}

async function readConidiadCliVersion(): Promise<string> {
  try {
    const raw = (
      await readFile(join(installSiblingDir(dirname(__filename)), CONIDIAD_VERSION_FILENAME), 'utf8')
    ).trim()
    if (raw) {
      return raw
    }
  } catch {
    // Fall back to the compiled version constant when `.version` is absent (dev runs).
  }
  return CONIDIAD_VERSION
}

function startConidiadProcess(): void {
  try {
    const argv = process.argv.slice(2)
    if ((argv.includes('--version') || argv.includes('-v')) && parseArgs(argv).version) {
      void readConidiadCliVersion().then((version) => {
        process.stdout.write(`${version}\n`)
        process.exit(0)
      }, failStartup)
      return
    }
    if ((argv.includes('--help') || argv.includes('-h')) && parseArgs(argv).help) {
      void main(argv).catch(failStartup)
      return
    }
    assertConidiadServerRuntime()
    const flag = process.argv[2]
    if (flag === CONIDIAD_NATIVE_PREFLIGHT_FLAG && process.argv.length === 3) {
      void resolveRustPtyHostBinary()
        .then((rustBin) => {
          if (rustBin) {
            const report = formatConidiadNativePreflightReport('ok', null)
            process.stdout.write(`${report}\n`, () => process.exit(0))
            return
          }
          return import('./native-runtime/node-pty-precondition').then(
            ({ checkNodePtyPrecondition }) => {
              const verdict = checkNodePtyPrecondition()
              const report = formatConidiadNativePreflightReport(
                verdict.status,
                verdict.reason ?? null
              )
              process.stdout.write(`${report}\n`, () => process.exit(0))
            }
          )
        })
        .catch(failStartup)
    } else if (
      (flag === CONIDIAD_STARTUP_PREFLIGHT_FLAG && process.argv.length === 4) ||
      (flag === CONIDIAD_PROFILE_PREFLIGHT_FLAG &&
        (process.argv.length === 4 || process.argv.length === 5))
    ) {
      void runConidiadProfilePreflight(process.argv[3], {
        nativeFeatures: flag === CONIDIAD_PROFILE_PREFLIGHT_FLAG,
        servedUserDataPath: process.argv[4]
      })
        // The owner reads EOF; lingering native handles must not keep this probe alive.
        .then(() => process.stdout.write('', () => process.exit(0)))
        .catch(failStartup)
    } else {
      // Stdout is the readiness API; send incidental diagnostics to stderr.
      reserveServeStdoutForReadiness()
      void preflightBundledConidiadStartup()
        .then(async (qualified) => {
          onNodePtyLoadFailure(() => void discardBundledConidiadStartupQualification())
          // Probe before deferred node-pty loading can crash this process; skip when the Rust
          // conidia-terminal-host binary is active or a slot qualified on this unchanged host.
          const rustPtyHostActive = (await resolveRustPtyHostBinary()) !== null
          if (
            runConidiadNativePreflightVerdict({ qualified: qualified || rustPtyHostActive }) !== 'ok'
          ) {
            forgetBundledConidiadStartupQualification()
          }
          return main()
        })
        .then(confirmBundledConidiadStartupQualified)
        .catch(failStartup)
    }
  } catch (error) {
    failStartup(error)
  }
}
