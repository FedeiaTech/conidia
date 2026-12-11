import type {
  RuntimeSkillCommandHost,
  RuntimeSkillCommandSurface
} from './runtime-skill-command-contract'

/** Loads the skill modules on first use so they stay out of startup. */
export function createLazyRuntimeSkillCommands(
  host: RuntimeSkillCommandHost
): RuntimeSkillCommandSurface {
  const bundled = () => import('./runtime-bundled-skill-install')
  return {
    planLocalBundledSkills: async (request) =>
      (await bundled()).planLocalBundledSkills(host, request),
    executeLocalBundledSkills: async (request) =>
      (await bundled()).executeLocalBundledSkills(host, request),
    autoUpdateLocalBundledSkills: async (request) =>
      (await bundled()).autoUpdateLocalBundledSkills(host, request),
    resolveSkillDiscoveryProviderRoots: async (target) =>
      (await import('./runtime-skill-provider-roots')).resolveSkillDiscoveryProviderRoots(
        host,
        target
      )
  }
}
