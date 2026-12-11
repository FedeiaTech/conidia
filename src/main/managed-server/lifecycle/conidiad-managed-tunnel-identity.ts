// Open forwards prove no identity; require an authenticated status call from the pinned server.
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import {
  pairedRuntimeConnectionFromOffer,
  type PairedRuntimeConnection
} from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { CONIDIAD_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-managed-runtime'
import {
  isRecoverableRemoteRuntimeConnectionError,
  toRemoteRuntimeClientErrorLike
} from '../../../shared/remote-runtime/remote-runtime-client-error-classification'
import { RemoteRuntimeClientError } from '../../../shared/remote-runtime/remote-runtime-client-error'
import {
  getPreferredPairedRuntimeConnection,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { verifyRuntimePairingIdentity } from '../../runtime/hosts/identity/runtime-environment-identity-verification'
import type { ServeReadiness } from '../../server/serve-readiness'
import { conidiadBoundPort } from './conidiad-managed-bound-port'
import { tunneledConidiadPairingCode } from './conidiad-tunneled-pairing'
import { ConidiadManagedPairingRepairFailedError } from './conidiad-managed-pairing-repair-failure'
import { quotePosixShellUnlessPlain } from '../../../shared/shell/launch/shell-argument-quoting'
import { RUNTIME_SERVER_REPLACED_STATUS_CODE } from '../../../shared/remote-runtime/host-status/runtime-host-status'

/** Unreachable proves no identity; unpaired is a refusal sealed by the pinned server key. */
export type ConidiadTunnelIdentity =
  | { verdict: 'verified' }
  /** `sealed`: the pinned key's handshake itself refused (close 4001/4003), not a guess from an odd answer. */
  | { verdict: 'foreign' | 'unreachable' | 'unpaired'; detail: string; sealed?: true }

export const CONIDIAD_IDENTITY_MISMATCH_CODE = 'conidiad_identity_mismatch'

/** `foreign-port`: another process answered; `replaced-server`: the host's own slot serves another key. */
export type ConidiadIdentityMismatchKind = 'foreign-port' | 'replaced-server'

export class ConidiadManagedIdentityError extends Error {
  readonly code = CONIDIAD_IDENTITY_MISMATCH_CODE
  private constructor(
    readonly kind: ConidiadIdentityMismatchKind,
    explanation: string,
    detail: string,
    /** A sealed refusal, not a catch-all `foreign` answer a restart can produce. */
    readonly sealed = false,
    /** A pinned WSL host's server now holds another key; already WSL-worded, never wrapped twice. */
    readonly wslHostKeyChanged = false
  ) {
    super(`${CONIDIAD_IDENTITY_MISMATCH_CODE}: ${explanation}: ${detail}`)
    this.name = 'ConidiadManagedIdentityError'
  }

  static foreignPort(
    remotePort: number,
    detail: string,
    sealed = false
  ): ConidiadManagedIdentityError {
    return new ConidiadManagedIdentityError(
      'foreign-port',
      `the server on remote port ${remotePort} is not this host’s Conidia server ` +
        '(another Conidia may be using that port)',
      detail,
      sealed
    )
  }

  /** SSH access alone can't re-pin a different server key, so only the user can re-pair. */
  static replacedServer(
    environment: { id: string; name: string },
    detail: string
  ): ConidiadManagedIdentityError {
    const environmentName = environment.name
    // Why the id: a name is free text, so pasting it into a shell could expand or pick another server.
    const selector = quotePosixShellUnlessPlain(environment.id)
    return new ConidiadManagedIdentityError(
      'replaced-server',
      `${environmentName} is not the Conidia server this desktop paired with (Conidia now connects ` +
        'to the host as a different SSH user, or the server was reinstalled), so reconnecting ' +
        `won’t restore access. To pair with the host’s current server, open the ⋯ menu on ` +
        `${environmentName} in Settings › Remote Conidia Servers and choose Forget… (or run ` +
        `\`conidia environment forget --environment ${selector} --yes\`), then click ` +
        'Connect on the SSH host',
      detail
    )
  }

  /** A WSL host's distro serves another key under its own account; keeps the refusal's kind. */
  static wslHostServer(
    distro: string,
    refused: ConidiadManagedIdentityError
  ): ConidiadManagedIdentityError {
    if (refused.wslHostKeyChanged) {
      return refused
    }
    const detail = refused.message.replace(`${CONIDIAD_IDENTITY_MISMATCH_CODE}: `, '')
    return new ConidiadManagedIdentityError(
      refused.kind,
      wslHostServerExplanation(distro),
      detail,
      refused.sealed
    )
  }

  /** A pinned WSL host refused by a server whose account holds another key: sealed, it ends retries. */
  static wslHostKeyChanged(distro: string, detail: string): ConidiadManagedIdentityError {
    return new ConidiadManagedIdentityError(
      'foreign-port',
      wslHostServerExplanation(distro),
      detail,
      true,
      true
    )
  }
}

function wslHostServerExplanation(distro: string): string {
  return (
    `the Conidia server in ${distro} is not the one this desktop paired with (it was ` +
    'reinstalled or its identity was reset), so reconnecting won’t restore access. Remove ' +
    'the WSL host and add it again'
  )
}

/** The refusal `wslHostKeyChanged` builds: this host's paired server no longer exists. */
export function isWslHostKeyChangedRefusal(error: unknown): error is ConidiadManagedIdentityError {
  return error instanceof ConidiadManagedIdentityError && error.wslHostKeyChanged
}

/** Status code of a refusal automatic retries can't clear (the pairing must change); null otherwise. */
export function managedConidiadRefusalNeedingUserCode(error: unknown): string | null {
  if (error instanceof ConidiadManagedIdentityError && error.kind === 'replaced-server') {
    return RUNTIME_SERVER_REPLACED_STATUS_CODE
  }
  return error instanceof ConidiadManagedPairingRepairFailedError ? 'unauthorized' : null
}

export const CONIDIAD_PAIRING_REJECTED_CODE = 'conidiad_pairing_rejected'

export class ConidiadManagedPairingRejectedError extends Error {
  readonly code = CONIDIAD_PAIRING_REJECTED_CODE
  constructor(detail: string) {
    super(
      `${CONIDIAD_PAIRING_REJECTED_CODE}: this host’s Conidia server no longer accepts ` +
        `this desktop's pairing (its saved devices were reset, or this desktop was removed ` +
        `there), so reconnecting alone won't restore access: ${detail}`
    )
    this.name = 'ConidiadManagedPairingRejectedError'
  }
}

export function conidiadIdentityRefusal(
  remotePort: number,
  identity: Exclude<ConidiadTunnelIdentity, { verdict: 'verified' }>
): Error {
  return identity.verdict === 'unpaired'
    ? new ConidiadManagedPairingRejectedError(identity.detail)
    : ConidiadManagedIdentityError.foreignPort(
        remotePort,
        identity.detail,
        identity.sealed === true
      )
}

// Key rejection closes the socket instead of returning a status reply.
const FOREIGN_CLOSE_CODES = new Set([4001, 4003])

export function classifyConidiadTunnelIdentityFailure(error: unknown): ConidiadTunnelIdentity {
  const detail = error instanceof Error ? error.message : String(error)
  // Only sealed access-grant refusals prove the pinned server answered.
  if (
    error instanceof RemoteRuntimeClientError &&
    error.code === 'unauthorized' &&
    error.pairingStage === 'access-grant'
  ) {
    return { verdict: 'unpaired', detail }
  }
  if (error instanceof RemoteRuntimeClientError && FOREIGN_CLOSE_CODES.has(error.closeCode ?? 0)) {
    return { verdict: 'foreign', detail, sealed: true }
  }
  return isRecoverableRemoteRuntimeConnectionError(toRemoteRuntimeClientErrorLike(error))
    ? { verdict: 'unreachable', detail }
    : { verdict: 'foreign', detail }
}

export async function verifyConidiadPairingIdentity(
  connection: PairedRuntimeConnection,
  expected: Pick<KnownRuntimeEnvironment, 'runtimeId' | 'pairedDeviceId'>
): Promise<ConidiadTunnelIdentity> {
  try {
    await verifyRuntimePairingIdentity(connection, expected)
    return { verdict: 'verified' }
  } catch (error) {
    return classifyConidiadTunnelIdentityFailure(error)
  }
}

export function verifyManagedConidiadTunnelIdentity(
  environment: KnownRuntimeEnvironment
): Promise<ConidiadTunnelIdentity> {
  if (!environment.conidiadDeployment) {
    return Promise.resolve({ verdict: 'verified' })
  }
  // Runtime/device IDs can change or become stale; pinned-key handshake and token acceptance prove identity.
  return verifyConidiadPairingIdentity(getPreferredPairedRuntimeConnection(environment), {
    runtimeId: null
  })
}

/** Fresh deploys have no saved pairing; reread readiness after foreign answers to follow port changes. */
export function deployedConidiadTunnelChecks(
  initial: ServeReadiness,
  rereadReadiness: () => Promise<ServeReadiness>
) {
  let readiness = initial
  return {
    readiness: () => readiness,
    remotePort: conidiadBoundPort(initial) ?? CONIDIAD_MANAGED_REMOTE_PORT,
    rereadRemotePort: async () => {
      readiness = await rereadReadiness()
      return conidiadBoundPort(readiness) ?? CONIDIAD_MANAGED_REMOTE_PORT
    },
    verify: async (localPort: number): Promise<ConidiadTunnelIdentity> => {
      const pairing = parsePairingCode(tunneledConidiadPairingCode(readiness, localPort))
      return pairing
        ? verifyConidiadPairingIdentity(pairedRuntimeConnectionFromOffer(pairing), {
            runtimeId: readiness.runtimeId || null
          })
        : { verdict: 'foreign', detail: 'This host’s Conidia server published an invalid pairing.' }
    }
  }
}
