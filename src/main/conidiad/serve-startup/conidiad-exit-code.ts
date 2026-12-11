import { ConidiadBindAddressError } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-bind-address'
import { ConidiadBundledRuntimeError } from '../runtime-launch/conidiad-bundled-runtime'
import { ConidiadInstanceLockError } from '../instance-lock/conidiad-data-root-privacy'
import { ProfileStateAccessError } from '../../persistence/profile-state/access/profile-state-access-error'
import { CONIDIAD_EXIT_CONFIGURATION } from './conidiad-configuration-exit'
import { SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE } from '../../../shared/app-lifecycle/launch/single-instance-exit-code'
import { CONIDIAD_EXIT_TERMINALS_NOT_DURABLE } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { ConidiadTerminalsNotDurableError } from './conidiad-serve-supervision'

export const CONIDIAD_EXIT_FAILED = 1

export function resolveConidiadExitCode(error: unknown): number {
  // Supervisors wait for an existing holder instead of abandoning the host.
  if (
    error instanceof ConidiadInstanceLockError &&
    error.code === 'conidiad_instance_lock_holder_unverifiable'
  ) {
    return SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
  }
  if (error instanceof ConidiadTerminalsNotDurableError) {
    return CONIDIAD_EXIT_TERMINALS_NOT_DURABLE
  }
  return error instanceof ConidiadInstanceLockError ||
    error instanceof ConidiadBindAddressError ||
    error instanceof ConidiadBundledRuntimeError ||
    error instanceof ProfileStateAccessError
    ? CONIDIAD_EXIT_CONFIGURATION
    : CONIDIAD_EXIT_FAILED
}
