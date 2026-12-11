import {
  resolveEnvironmentSkillProviderRoots,
  resolveWslSkillProviderRoots,
  withClaudeSkillProviderRoot
} from '../../../skills/providers/skill-provider-runtime-roots'
import type { SkillProviderRootOverrides } from '../../../skills/providers/skill-provider-destinations'
import { toLinuxPath } from '../../../../shared/file-access/wsl-paths'
import type { RuntimeSkillCommandHost } from './runtime-skill-command-contract'

export async function resolveSkillDiscoveryProviderRoots(
  host: RuntimeSkillCommandHost,
  target: { kind: 'native-host' | 'wsl'; distro?: string }
): Promise<SkillProviderRootOverrides> {
  const wslDistro = target.kind === 'wsl' ? target.distro : undefined
  const roots = withClaudeSkillProviderRoot(
    wslDistro
      ? await resolveWslSkillProviderRoots(wslDistro)
      : resolveEnvironmentSkillProviderRoots(),
    host.getClaudeConfigDirectory?.(wslDistro ? { runtime: 'wsl', wslDistro } : { runtime: 'host' })
  )
  return target.kind === 'wsl'
    ? Object.fromEntries(
        Object.entries(roots).map(([provider, root]) => [provider, toLinuxPath(root)])
      )
    : roots
}
