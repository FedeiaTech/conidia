// Remember failures only for this session so restarting retries once.
export type ConidiadUpdateFailureHost = { kind: 'ssh' | 'wsl'; id: string }

export type ConidiadUpdateFailure = { code: string; reason: string }

const failedThisLaunch = new Map<string, ConidiadUpdateFailure>()

function key(host: ConidiadUpdateFailureHost): string {
  return `${host.kind}:${host.id}`
}

export function recordConidiadUpdateFailedThisLaunch(
  host: ConidiadUpdateFailureHost,
  failure: ConidiadUpdateFailure
): void {
  failedThisLaunch.set(key(host), failure)
}

export function conidiadUpdateFailureThisLaunch(
  host: ConidiadUpdateFailureHost
): ConidiadUpdateFailure | null {
  return failedThisLaunch.get(key(host)) ?? null
}

export function conidiadUpdateFailedThisLaunch(host: ConidiadUpdateFailureHost): boolean {
  return failedThisLaunch.has(key(host))
}

export function clearConidiadUpdateFailedThisLaunch(host: ConidiadUpdateFailureHost): void {
  failedThisLaunch.delete(key(host))
}
