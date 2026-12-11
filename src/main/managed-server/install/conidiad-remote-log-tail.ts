// Decorate logged errors with a bounded redacted host tail, never telemetry; missing host evidence preserves the original failure.
import { redactString } from '../../../shared/observability/redactor'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { CONIDIAD_LOG_FILENAME } from './conidiad-remote-host-support'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  conidiadWindowsSlotOpCommand,
  readConidiadWindowsEncodedAnswer
} from './conidiad-remote-windows-node'
import { CONIDIAD_WINDOWS_LOG_TAIL_MARKER } from '../host-state/conidiad-windows-host-script'
import type { ConidiadRemoteExecTarget } from './conidiad-remote-runtime-control'

export const CONIDIAD_LOG_TAIL_LINES = 40
export const CONIDIAD_LOG_TAIL_MAX_BYTES = 8 * 1024
// Error decoration must not add an unbounded delay.
const CONIDIAD_LOG_TAIL_TIMEOUT_MS = 10_000

export function conidiadLogTailCommand(host: RemoteHostPlatform, slotDir: string): string {
  const log = joinRemotePath(host, slotDir, CONIDIAD_LOG_FILENAME)
  if (isWindowsRemoteHost(host)) {
    return conidiadWindowsSlotOpCommand(host, slotDir, 'log-tail', [
      log,
      String(CONIDIAD_LOG_TAIL_MAX_BYTES)
    ])
  }
  return `tail -c ${CONIDIAD_LOG_TAIL_MAX_BYTES} ${quotePosixShell(log)} 2>/dev/null || true`
}

export function parseConidiadLogTail(host: RemoteHostPlatform, output: string): string | null {
  const raw = isWindowsRemoteHost(host)
    ? (readConidiadWindowsEncodedAnswer(output, CONIDIAD_WINDOWS_LOG_TAIL_MARKER) ?? '')
    : output
  const bounded = Buffer.from(raw, 'utf8').subarray(-CONIDIAD_LOG_TAIL_MAX_BYTES).toString('utf8')
  const lines = bounded.replace(/\s+$/u, '').split(/\r?\n/u).slice(-CONIDIAD_LOG_TAIL_LINES)
  const tail = redactString(lines.join('\n'))
  return tail.trim() ? tail : null
}

async function readConidiadLogTail(
  target: ConidiadRemoteExecTarget,
  slotDir: string
): Promise<string | null> {
  try {
    // Observe cancellation failures without reusing the already-aborted request signal.
    const output = await execCommand(target.conn, conidiadLogTailCommand(target.host, slotDir), {
      wrapCommand: target.host.commandDialect !== 'powershell',
      timeoutMs: CONIDIAD_LOG_TAIL_TIMEOUT_MS
    })
    return parseConidiadLogTail(target.host, output)
  } catch (error) {
    console.warn('[ssh] Could not read the conidiad.log tail:', error)
    return null
  }
}

export async function withConidiadLogTail(
  target: ConidiadRemoteExecTarget,
  slotDir: string,
  message: string
): Promise<string> {
  const tail = await readConidiadLogTail(target, slotDir)
  return tail ? `${message}\nLast lines of conidiad.log:\n${tail}` : message
}
