import type { ConidiadManagedRefusal } from './conidiad-managed-runtime'
import type { ConidiadDaemonRetirementVerdict } from './conidiad-stop-request'

export type ConidiadDecommissionResult =
  | {
      outcome: 'decommissioned'
      version: string
      /** The daemon's fate: `retired`, or kept with its terminals (`live`/`unverifiable`). */
      retirement: ConidiadDaemonRetirementVerdict
    }
  | ConidiadManagedRefusal
