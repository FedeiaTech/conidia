import type { ConidiadMigrationCatalogState } from '../../../../shared/conidiad-migration/conidiad-migration-manifest'

export async function resolveDurableConidiadCatalogMutation(
  mutate: () => Promise<ConidiadMigrationCatalogState>,
  read: () => Promise<ConidiadMigrationCatalogState>,
  accepted: (state: ConidiadMigrationCatalogState) => boolean
) {
  try {
    return await mutate()
  } catch (mutationError) {
    let observed: ConidiadMigrationCatalogState
    try {
      observed = await read()
    } catch {
      throw mutationError
    }
    if (!accepted(observed)) {
      throw mutationError
    }
  }
  // State reads may reflect unflushed mutations; an idempotent acknowledgment proves durability.
  return mutate()
}
