// Resumed stale holders must prove their generation on-host before every step, preventing writes or release under a successor's fence.
import { AsyncLocalStorage } from 'node:async_hooks'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'

export const CONIDIAD_FENCE_OWNER_FILENAME = '.conidia-fence-owner'
export const CONIDIAD_FENCE_LOST_MARKER = '__CONIDIAD_FENCE_LOST__'
/** EX_TEMPFAIL: this superseded generation cannot retry its step. */
export const CONIDIAD_FENCE_LOST_EXIT = 75

export type ConidiadFence = { lockDir: string; token: string }

const scope = new AsyncLocalStorage<ConidiadFence>()

export function runWithConidiadFence<T>(fence: ConidiadFence, run: () => Promise<T>): Promise<T> {
  return scope.run(fence, run)
}

export function currentConidiadFence(): ConidiadFence | null {
  return scope.getStore() ?? null
}

export class ConidiadFenceLostError extends Error {
  constructor() {
    super(
      "This run's activation fence was taken over by another run, so it stopped before changing the host."
    )
    this.name = 'ConidiadFenceLostError'
  }
}

export function posixConidiadFenceOwnedTest(fence: ConidiadFence): string {
  const owner = quotePosixShell(
    `${fence.lockDir.replace(/\/+$/u, '')}/${CONIDIAD_FENCE_OWNER_FILENAME}`
  )
  return `[ "$(cat ${owner} 2>/dev/null)" = ${quotePosixShell(fence.token)} ]`
}

export function posixConidiadFenceGuard(fence: ConidiadFence): string {
  return `${posixConidiadFenceOwnedTest(fence)} || { echo ${CONIDIAD_FENCE_LOST_MARKER}; exit ${CONIDIAD_FENCE_LOST_EXIT}; };`
}

/** Use exit status and stdout; error messages quote commands containing the marker even when no guard failed. */
export function isConidiadFenceLost(error: unknown): boolean {
  if (!isSshCommandExitError(error)) {
    return false
  }
  // `powershell -Command` reports any nonzero native exit as 1.
  const exited = error.exitCode === CONIDIAD_FENCE_LOST_EXIT || error.exitCode === 1
  return exited && error.stdout.trim().split(/\r?\n/u).at(-1) === CONIDIAD_FENCE_LOST_MARKER
}
