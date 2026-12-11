/** Desktop main publishes managed-server actions for runtime RPC; headless hosts without a registry advertise none. */
import type {
  ConidiadManagedPastLiveTerminals,
  ConidiadManagedCancelStopResult,
  ConidiadManagedDeployResult,
  ConidiadManagedForgetResult,
  ConidiadManagedRecoveryResult,
  ConidiadManagedRollbackResult,
  ConidiadManagedRuntimeStatus,
  ConidiadManagedStopResult
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'

export type ManagedServerActions = {
  /** `terminalCensus: false` reports terminals as uncounted instead of asking the server. */
  status: (
    selector: string,
    options?: { terminalCensus?: boolean }
  ) => Promise<ConidiadManagedRuntimeStatus>
  update: (
    selector: string,
    force: boolean,
    pastLiveTerminals?: ConidiadManagedPastLiveTerminals,
    /** With force, accepts that terminals conidiad runs itself end when the census cannot count them. */
    endInProcessTerminals?: boolean
  ) => Promise<ConidiadManagedDeployResult>
  rollback: (selector: string) => Promise<ConidiadManagedRollbackResult>
  /** `acceptChangedState` restores the snapshot over state a rejected build changed. */
  recover: (selector: string, acceptChangedState?: boolean) => Promise<ConidiadManagedRecoveryResult>
  stop: (selector: string) => Promise<ConidiadManagedStopResult>
  cancelStop: (selector: string) => Promise<ConidiadManagedCancelStopResult>
  forget: (selector: string) => Promise<ConidiadManagedForgetResult>
  /** Forget only while another saved entry still manages the same server. */
  forgetRedundant: (selector: string) => Promise<ConidiadManagedForgetResult>
}

let registered: ManagedServerActions | null = null

export function registerManagedServerActions(actions: ManagedServerActions | null): void {
  registered = actions
}

export function getManagedServerActions(): ManagedServerActions | null {
  return registered
}
