import type { SkillProviderRootOverrides } from '../../../skills/providers/skill-provider-destinations'
import type {
  BundledSkillAutoUpdateRequest,
  LocalBundledSkillExecuteRequest,
  BundledSkillInstallResult,
  BundledSkillPlan,
  LocalBundledSkillPlanRequest
} from '../../../../shared/skills/bundled/bundled-skill-plan'

export type RuntimeSkillCommandSurface = {
  planLocalBundledSkills(request: LocalBundledSkillPlanRequest): Promise<BundledSkillPlan>
  executeLocalBundledSkills(
    request: LocalBundledSkillExecuteRequest
  ): Promise<BundledSkillInstallResult>
  autoUpdateLocalBundledSkills(
    request: BundledSkillAutoUpdateRequest
  ): Promise<BundledSkillInstallResult>
  resolveSkillDiscoveryProviderRoots(target: {
    kind: 'native-host' | 'wsl'
    distro?: string
  }): Promise<SkillProviderRootOverrides>
}

export type RuntimeSkillCommandHost = {
  getUserDataPath(): string
  getClaudeConfigDirectory?(
    target: { runtime: 'host' } | { runtime: 'wsl'; wslDistro: string }
  ): string | null
  skillTransactionRecovery: Promise<unknown>
}
