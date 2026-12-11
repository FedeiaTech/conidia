import type {
  ConidiaHooks,
  RepoHookSettings,
  SetupRunPolicy
} from '../../workspace-setup/conidia-yaml-hook-types'
import type { SetupConfig } from '../../workspace-setup/hooks/conidia-hook-setup-config'
export type GroupHookCheckResult = {
  status?: 'ok' | 'error'
  hasHooks: boolean
  hooks: ConidiaHooks | null
  mayNeedUpdate: boolean
  unavailable?: 'wsl-distro-stopped' | 'wsl-distro-unverifiable'
  hookSettings?: RepoHookSettings
  setupRunPolicy: SetupRunPolicy
  setupConfig: SetupConfig | null
}
