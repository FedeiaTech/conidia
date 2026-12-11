import type * as core from './runtime-environment-managed-conidiad-operations'
import { submitEnvironmentStoreCommand } from './runtime-environment-store-worker-client'

export async function addManagedConidiadEnvironment(
  ...args: Parameters<typeof core.addManagedConidiadEnvironment>
): Promise<ReturnType<typeof core.addManagedConidiadEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'addManagedConidiadEnvironment',
    args
  })
  if (reply.operation !== 'addManagedConidiadEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function removeManagedConidiadEnvironment(
  ...args: Parameters<typeof core.removeManagedConidiadEnvironment>
): Promise<ReturnType<typeof core.removeManagedConidiadEnvironment>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'removeManagedConidiadEnvironment',
    args
  })
  if (reply.operation !== 'removeManagedConidiadEnvironment') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function refreshManagedConidiadPairing(
  ...args: Parameters<typeof core.refreshManagedConidiadPairing>
): Promise<ReturnType<typeof core.refreshManagedConidiadPairing>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'refreshManagedConidiadPairing',
    args
  })
  if (reply.operation !== 'refreshManagedConidiadPairing') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function moveManagedConidiadLocalPort(
  ...args: Parameters<typeof core.moveManagedConidiadLocalPort>
): Promise<ReturnType<typeof core.moveManagedConidiadLocalPort>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'moveManagedConidiadLocalPort',
    args
  })
  if (reply.operation !== 'moveManagedConidiadLocalPort') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}

export async function recordManagedConidiadMigration(
  ...args: Parameters<typeof core.recordManagedConidiadMigration>
): Promise<ReturnType<typeof core.recordManagedConidiadMigration>> {
  const reply = await submitEnvironmentStoreCommand({
    operation: 'recordManagedConidiadMigration',
    args
  })
  if (reply.operation !== 'recordManagedConidiadMigration') {
    throw new Error('Unexpected environment store response')
  }
  return reply.value
}
