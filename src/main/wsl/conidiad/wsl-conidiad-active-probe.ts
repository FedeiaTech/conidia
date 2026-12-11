/**
 * WSL reads an active slot's liveness, readiness and pid in one guest command; SSH keeps
 * `probeActiveConidiadReadiness`'s separate reads. The answers are judged exactly as those are.
 */
import type { ConidiadHostTarget } from '../../managed-server/install/conidiad-host-transport'
import type { ConidiadRemoteContext } from '../../managed-server/install/conidiad-remote-context'
import { conidiadLivenessProbeCommand } from '../../managed-server/install/conidiad-remote-launch'
import { readConidiadReadinessNowCommand } from '../../managed-server/install/conidiad-remote-readiness-wait'
import { execConidiadRemote } from '../../managed-server/install/conidiad-remote-runtime-control'
import { CONIDIAD_PID_FILENAME } from '../../managed-server/install/conidiad-remote-host-support'
import { managedConidiadInstallDir } from '../../managed-server/lifecycle/conidiad-managed-runtime-context'
import {
  activeConidiadReadinessFromOutput,
  assertActiveConidiadLive,
  ConidiadActiveReadinessError
} from '../../managed-server/activation/conidiad-active-readiness'
import { computeLocalConidiadBuildHash } from '../../managed-server/install/conidiad-local-build-hash'
import type { ServeReadiness } from '../../server/serve-readiness'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { CONIDIAD_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/conidiad-server-launch-env'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'

const SECTION_END = '__CONIDIA_WSL_ACTIVE_PROBE_END__'
const WSL_HOST_LAUNCH = '__CONIDIA_WSL_HOST_LAUNCH__'
const OTHER_LAUNCH = '__CONIDIA_OTHER_LAUNCH__'

/**
 * How the serving conidiad was started: by a WSL host (it carries the marker), some other way
 * (usually an SSH host pointed at the distro), or unknown when its environment is unreadable.
 */
export type WslConidiadLaunchMode = 'wsl-host' | 'other' | 'unknown'

type WslContext = ConidiadRemoteContext<ConidiadHostTarget>

function pidFile(context: WslContext, fullVersion: string): string {
  return quotePosixShell(
    joinRemotePath(
      context.host,
      managedConidiadInstallDir(context, fullVersion),
      CONIDIAD_PID_FILENAME
    )
  )
}

function pidCommand(context: WslContext, fullVersion: string): string {
  return `cat ${pidFile(context, fullVersion)} 2>/dev/null || true`
}

/**
 * The readiness file says nothing of the launch, so read the process's own environment. An
 * unreadable or empty one (another user's process, a kernel thread) prints nothing: unknown.
 */
function launchModeCommand(context: WslContext, fullVersion: string): string {
  return (
    `conidiad_lp=$(cat ${pidFile(context, fullVersion)} 2>/dev/null); case "$conidiad_lp" in "" | *[!0-9]*) ;; ` +
    `*) conidiad_le=$(tr '\\0' '\\n' 2>/dev/null < "/proc/$conidiad_lp/environ"); ` +
    `if [ -n "$conidiad_le" ]; then if printf '%s\\n' "$conidiad_le" | ` +
    `grep -qx ${quotePosixShell(`${CONIDIAD_WSL_HOST_ENV}=1`)}; then echo ${WSL_HOST_LAUNCH}; ` +
    `else echo ${OTHER_LAUNCH}; fi; fi;; esac`
  )
}

function parseLaunchMode(output: string): WslConidiadLaunchMode {
  // A pid file without its newline runs the pid and the answer together.
  return output.includes(WSL_HOST_LAUNCH)
    ? 'wsl-host'
    : output.includes(OTHER_LAUNCH)
      ? 'other'
      : 'unknown'
}

function parsePid(output: string): number | null {
  const pid = Number.parseInt(output, 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export async function readWslConidiadPid(
  context: WslContext,
  fullVersion: string,
  signal?: AbortSignal
): Promise<number | null> {
  return parsePid(
    await execCommand(context.connection, pidCommand(context, fullVersion), { signal })
  )
}

/** Each section ends with a marker on its own line; the newline before it is the probe's own. */
export function wslConidiadActiveProbeCommand(context: WslContext, fullVersion: string): string {
  const installDir = managedConidiadInstallDir(context, fullVersion)
  const end = `printf '\\n%s\\n' ${SECTION_END}`
  return [
    conidiadLivenessProbeCommand(context.host, installDir),
    end,
    readConidiadReadinessNowCommand(context.host, installDir),
    end,
    pidCommand(context, fullVersion),
    // Same section as the pid: parsePid reads only its first number.
    launchModeCommand(context, fullVersion)
  ].join('\n')
}

export async function probeWslActiveConidiad(
  context: WslContext,
  localConidiadDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<{ readiness: ServeReadiness; pid: number | null; launch: WslConidiadLaunchMode }> {
  const output = await execConidiadRemote(
    { conn: context.connection, host: context.host, signal },
    wslConidiadActiveProbeCommand(context, fullVersion)
  )
  const sections = output.split(`\n${SECTION_END}\n`)
  if (sections.length !== 3) {
    throw new ConidiadActiveReadinessError(
      'unverifiable',
      `conidiad ${fullVersion} process state is unverifiable.`
    )
  }
  const [liveness = '', readiness = '', pid = ''] = sections
  const expectation = { buildHash: computeLocalConidiadBuildHash(localConidiadDir), fullVersion }
  assertActiveConidiadLive(liveness, expectation)
  return {
    readiness: activeConidiadReadinessFromOutput(context.host, readiness, expectation),
    pid: parsePid(pid),
    launch: parseLaunchMode(pid)
  }
}
