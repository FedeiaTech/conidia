export const CONIDIAD_PAIRING_REPAIR_FAILED_CODE = 'conidiad_pairing_repair_failed'

export class ConidiadManagedPairingRepairFailedError extends Error {
  readonly code = CONIDIAD_PAIRING_REPAIR_FAILED_CODE
  constructor(reason: string) {
    super(
      `${CONIDIAD_PAIRING_REPAIR_FAILED_CODE}: the Conidia server on this host no longer accepts this ` +
        `computer, and Conidia couldn't pair with it again over SSH: ${reason}. Nothing on the host ` +
        `was stopped; its terminals can't be verified until Conidia pairs again. Connect again to retry.`
    )
    this.name = 'ConidiadManagedPairingRepairFailedError'
  }
}
