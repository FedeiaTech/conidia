import type { SshTarget, SshTargetOwner } from './ssh-types'

/** The runtime id phase-3 builds wrote into `owner` before the fence moved to `conidiadFence`. */
const LEGACY_MANAGED_CONIDIAD_RUNTIME_ID_PREFIX = 'managed-conidiad:'

/** The managed Conidia server this host serves, or null for a direct SSH host. */
export function getManagedConidiadFenceEnvironmentId(
  target: Pick<SshTarget, 'conidiadFence'> | undefined
): string | null {
  return target?.conidiadFence?.environmentId || null
}

/** Every server id a managed-host claim names: its fence and any unfinished setup. */
export function getManagedConidiadClaimEnvironmentIds(
  target: Pick<SshTarget, 'conidiadFence' | 'conidiadProvisioning'>
): string[] {
  return [target.conidiadFence?.environmentId, target.conidiadProvisioning?.requestId].filter(
    (id): id is string => id !== undefined
  )
}

/** Reads a legacy `owner` fence, only to migrate it to `conidiadFence` on load. */
export function getLegacyManagedConidiadOwnerEnvironmentId(
  owner: SshTargetOwner | undefined
): string | null {
  if (!owner?.runtimeId.startsWith(LEGACY_MANAGED_CONIDIAD_RUNTIME_ID_PREFIX)) {
    return null
  }
  return owner.runtimeId.slice(LEGACY_MANAGED_CONIDIAD_RUNTIME_ID_PREFIX.length) || null
}

export function isEphemeralRuntimeSshOwner(owner: SshTargetOwner | undefined): boolean {
  return (
    owner?.type === 'on-demand-runtime' && getLegacyManagedConidiadOwnerEnvironmentId(owner) === null
  )
}

/** Every VM a recipe makes shares its label, so the runtime id keeps their server names unique. */
export function managedConidiadServerName(target: Pick<SshTarget, 'label' | 'owner'>): string {
  const runtimeId = isEphemeralRuntimeSshOwner(target.owner) ? target.owner?.runtimeId : undefined
  return runtimeId ? `${target.label} VM ${runtimeId.slice(-8)}` : target.label
}

/** Refusal for a new desktop automation on a host whose managed Conidia server owns its automations. */
export function moveProjectToManagedHostFirst(host: string): string {
  return `Move this project to ${host} first.`
}
