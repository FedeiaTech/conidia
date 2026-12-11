import type { RuntimeMobileSessionFileTab } from '../remote-runtime/session-graph/runtime-mobile-session-tab-contracts'

/** Names the paired server a row's file or page lives on, for runtimes to keep from other runtimes. */
export function editorRowHost(file: {
  runtimeEnvironmentId?: string | null
}): Pick<RuntimeMobileSessionFileTab, 'hostRuntimeEnvironmentId'> {
  const hostRuntimeEnvironmentId = file.runtimeEnvironmentId?.trim()
  return hostRuntimeEnvironmentId ? { hostRuntimeEnvironmentId } : {}
}
