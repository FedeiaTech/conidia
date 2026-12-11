import { join } from 'node:path'
import { prepareConidiadSecretStore } from '../host-runtime/conidiad-host-adapters'

export async function prepareConidiadSecretStoreAndMigrate(userDataPath: string): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { migratePlaintextCredentials, conidiadCredentialRoot } =
    await import('./conidiad-plaintext-credential-migration')
  // Keep sealing keys outside disposable CONIDIA_USER_DATA roots.
  if (await prepareConidiadSecretStore(conidiadCredentialRoot(), userDataPath)) {
    await migratePlaintextCredentials(getSecretStore())
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, 'conidia-data.json') })
}
