/** Whether a started worker stays open after it reports when the caller asked nothing: a worker in its
 *  own new workspace is that workspace's chat, so it stays. */
export function workerKeepOpenByDefault(worktree: string | undefined): boolean {
  return worktree === 'new-child' || worktree === 'new-top-level'
}

/** Tells the CLI whether to keep the worker open when it asked nothing; older CLIs ignore it. */
export function withKeepOpenDefault<T>(worktree: string | undefined, receipt: T): T {
  if (!receipt || typeof receipt !== 'object' || !('dispatchId' in receipt)) {
    return receipt
  }
  if (typeof receipt.dispatchId !== 'string') {
    return receipt
  }
  return { ...receipt, keepOpenByDefault: workerKeepOpenByDefault(worktree) }
}
