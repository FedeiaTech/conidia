import { readWslHostDeployments } from '../../../shared/remote-runtime/host-store/runtime-environment-registry'
import {
  wslHostsPolicyMovedProjects,
  wslHostsPolicyState
} from '../../../shared/remote-runtime/wsl-hosts/wsl-hosts-policy'
import { listWslMoveCutovers } from '../../persistence/moving-wsl-projects/cutover-recovery/wsl-move-cutover-journal'
import { configureWslHostsGate } from './wsl-host-gate'

/** Reads saved work only once the internal gate is closed; no remote policy applies. */
export async function configureWslHostsGateFromDisk(userDataPath: string): Promise<void> {
  await configureWslHostsGate({
    hasSavedWslHost: async () =>
      (await readWslHostDeployments(userDataPath)).deployments.length > 0,
    // Any journal entry, committed or not: recovery must reset an in-flight move whose host is gone.
    hasWslMoveCutover: () => listWslMoveCutovers(userDataPath).length > 0,
    policy: () => wslHostsPolicyState(null),
    movedProjects: () => wslHostsPolicyMovedProjects(null)
  })
}
