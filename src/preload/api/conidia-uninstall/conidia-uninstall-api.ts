import type {
  ConidiaUninstallFinishAction,
  ConidiaUninstallPlan,
  ConidiaUninstallRunStepArgs
} from '../../../shared/uninstall/conidia-uninstall-types'

export type ConidiaUninstallApi = {
  /** Read-only: what the cleanup would change on this machine. */
  getPlan: () => Promise<ConidiaUninstallPlan>
  /** Runs one step and returns the whole plan with that step's entries updated. */
  runStep: (args: ConidiaUninstallRunStepArgs) => Promise<ConidiaUninstallPlan>
  finish: (action: ConidiaUninstallFinishAction) => Promise<void>
}
