import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { getDefaultPersistedState } from '../../../shared/conidia-profiles/constants'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { createInitialHomeWorkspaceState } from '../../persistence/loading-store/profile-loading/initial-home-workspace'
import { LoadedCohortMigrationOperations } from '../../persistence/loading-store/profile-loading/loaded-cohort-migrations'
import { acquireProfileStateRuntimeAdmission } from '../../persistence/profile-state/access/profile-state-access'
import '../../persistence/profile-state/database/profile-state-database'
import { isSqliteAvailable } from '../../sqlite/sync-database'
import { migrateProfileStateToSqlite } from '../../persistence/profile-state/startup/profile-state-migration'
import {
  getConidiaProfileDataFile,
  getConidiaProfileStateDatabaseFile,
  getProfileUserDataPath
} from '../profile-storage-paths'

export function initializeNewConidiaProfileState(
  profileId: string,
  telemetry: GlobalSettings['telemetry'],
  userDataPath = getProfileUserDataPath()
): void {
  if (!isSqliteAvailable()) {
    throw new Error('Creating profile state requires the bundled Conidia runtime.')
  }
  const admission = acquireProfileStateRuntimeAdmission(userDataPath)
  try {
    const dataFile = getConidiaProfileDataFile(profileId, userDataPath)
    const databaseFile = getConidiaProfileStateDatabaseFile(profileId, userDataPath)
    if (existsSync(dataFile) || existsSync(databaseFile)) {
      return
    }
    const defaults = getDefaultPersistedState(homedir())
    const cohorts = new LoadedCohortMigrationOperations({ loadNeedsSave: false })
    const initial = cohorts.migrateCohortSeeds(
      telemetry
        ? cohorts.migrateTelemetry(
            {
              ...defaults,
              settings: {
                ...defaults.settings,
                telemetry
              }
            },
            true
          )
        : cohorts.migrateTelemetry(defaults, false),
      false
    )
    const initialState = createInitialHomeWorkspaceState(
      cohorts.seedWorktreeCardStyle(
        cohorts.seedDeleteConidiaChatsWithWorkspace(initial, undefined),
        undefined
      )
    )
    const migrated = migrateProfileStateToSqlite({
      dataFile,
      databaseFile,
      profileId,
      expectedLegacyJson: undefined,
      serializedState: JSON.stringify({
        ...initialState,
        chatUiLaunchTipAudience: cohorts.captureChatUiLaunchTipAudience(undefined)
      })
    })
    migrated.authority.close()
  } finally {
    admission.release()
  }
}
