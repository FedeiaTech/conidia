import { createProfileStateStoreForStartup } from '../../persistence/profile-state/startup/profile-state-startup-authority'
import type { ProfileStateStoreFactoryResult } from '../../persistence/profile-state/startup/profile-state-store-factory'
import { ensureActiveConidiaProfile } from '../../conidia-profiles/profile-index-store'
import { initConidiaProfilePaths } from '../../conidia-profiles/profile-storage-paths'
import { initSshHostKeyStoreFile } from '../../ssh/host-keys/ssh-host-key-store'
import { initConidiadHeldFenceTokenFile } from '../../managed-server/activation/conidiad-held-fence-tokens'
import { isWslHostConidiadProcess } from '../../wsl/filesystem/wsl-guest-windows-drive-path'
import { recordConidiadServedProfile } from '../conidiad-served-profile'

/** WSL hosts are held to a per-distro memory budget; the idle writer thread costs ~13-15 MB. */
export const WSL_HOST_PROFILE_WRITER_IDLE_STOP_MS = 60_000

/** SSH hosts and the desktop keep their writer thread running. */
export function conidiadProfileWriterIdleStopMs(
  isWslHost: () => boolean = isWslHostConidiadProcess
): number | undefined {
  return isWslHost() ? WSL_HOST_PROFILE_WRITER_IDLE_STOP_MS : undefined
}

type ConidiadProfileStateStartup = {
  store: ProfileStateStoreFactoryResult['store']
  authority: {
    backend: ProfileStateStoreFactoryResult['backend']
    classification: ProfileStateStoreFactoryResult['classification']
    authority_mode: 'sqlite-established'
    runtime: 'conidiad'
    migrated: boolean
  }
}

export async function createConidiadProfileStateStartup(
  userDataPath: string
): Promise<ConidiadProfileStateStartup> {
  initConidiaProfilePaths()
  const profile = ensureActiveConidiaProfile(userDataPath)
  // Real persistence avoids falsely empty RPCs; headless authority keeps automations owned by this host.
  const result = await createProfileStateStoreForStartup({
    userDataPath,
    dataFile: profile.dataFile,
    databaseFile: profile.stateDatabaseFile,
    profileId: profile.profile.id,
    runtime: 'conidiad',
    storageAuthority: 'runtime',
    writerIdleStopMs: conidiadProfileWriterIdleStopMs()
  })
  const authority = {
    backend: result.backend,
    classification: result.classification,
    authority_mode: 'sqlite-established' as const,
    runtime: 'conidiad' as const,
    migrated: result.migrated
  }
  try {
    initSshHostKeyStoreFile(profile.dataFile)
    initConidiadHeldFenceTokenFile(profile.dataFile)
    recordConidiadServedProfile(profile.profile.id)
    return { store: result.store, authority }
  } catch (error) {
    try {
      await result.store.freezeWritesAsync()
    } catch (closeError) {
      console.error(
        '[persistence] Failed to close profile persistence after startup failure:',
        closeError
      )
    }
    throw error
  }
}
