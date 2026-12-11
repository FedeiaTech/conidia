import { lstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import type {
  BundledSkillAutoUpdateRequest,
  BundledSkillInstallResult,
  LocalBundledSkillExecuteRequest,
  BundledSkillPlan,
  LocalBundledSkillPlanRequest
} from '../../../../shared/skills/bundled/bundled-skill-plan'
import {
  localBundledSkillInput,
  type BundledSkillSelection
} from '../../../skills/bundled-skill-install/bundled-skill-local-host'
import {
  autoUpdateInstalledBundledSkills,
  installBundledSkills,
  previewBundledSkillInstall,
  type BundledSkillServiceInput
} from '../../../skills/bundled-skill-install/bundled-skill-installation'
import { clearSkillDiscoveryCaches } from '../../../skills/discovery/skill-discovery-target'
import type { RuntimeSkillCommandHost } from './runtime-skill-command-contract'

/** Named skills are an install for the host's agents; otherwise update what is installed. */
function bundledSkillSelection(request: LocalBundledSkillPlanRequest): BundledSkillSelection {
  return {
    ...(request.names ? { names: request.names } : { installedOnly: true }),
    ...(request.force ? { force: request.force } : {})
  }
}

async function resolveHomeDirectory(): Promise<string> {
  const home = homedir()
  const stat = await lstat(home).catch(() => null)
  if (!stat?.isDirectory()) {
    throw new Error('skill-install-home-unavailable')
  }
  return realpath(home)
}

// Install globally for the user's agents; Update skills without names never adds uninstalled skills. Remote hosts plan via their own RPC.
async function appInput(
  host: RuntimeSkillCommandHost,
  request: LocalBundledSkillPlanRequest
): Promise<BundledSkillServiceInput> {
  const homeDirectory = await resolveHomeDirectory()
  // Recovery may still hold these paths for an interrupted delete.
  await host.skillTransactionRecovery
  return localBundledSkillInput({
    userDataPath: host.getUserDataPath(),
    destination: { scope: 'global', homeDirectory },
    ...(request.agent ? { agents: [request.agent] } : {}),
    ...(request.includeAgent ? { includeAgent: request.includeAgent } : {}),
    claudeConfigDirectory: host.getClaudeConfigDirectory?.({ runtime: 'host' }),
    selection: bundledSkillSelection(request)
  })
}

export async function planLocalBundledSkills(
  host: RuntimeSkillCommandHost,
  request: LocalBundledSkillPlanRequest
): Promise<BundledSkillPlan> {
  return previewBundledSkillInstall(await appInput(host, request))
}

export async function executeLocalBundledSkills(
  host: RuntimeSkillCommandHost,
  { planDigest, request }: LocalBundledSkillExecuteRequest
): Promise<BundledSkillInstallResult> {
  const result = await installBundledSkills(await appInput(host, request), planDigest)
  // Discovery would otherwise serve its pre-install answer from cache.
  clearSkillDiscoveryCaches()
  return result
}

export async function autoUpdateLocalBundledSkills(
  host: RuntimeSkillCommandHost,
  { names, recordOnly }: BundledSkillAutoUpdateRequest
): Promise<BundledSkillInstallResult> {
  const input = await appInput(host, {})
  const result = await autoUpdateInstalledBundledSkills({
    ...input,
    names,
    ...(recordOnly ? { recordOnly } : {})
  })
  clearSkillDiscoveryCaches()
  return result
}
