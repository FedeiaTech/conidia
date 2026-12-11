/** A phone a paired desktop relays here asks for a pairing of its own, so it keeps reaching this
 *  server while that desktop sleeps. The offer is chained to the phone's delegated row: unpairing
 *  the phone on the desktop, or revoking the desktop here, revokes it too. */
import type { DelegatedPhoneServerOfferResult } from '../../../../../shared/remote-runtime/pairing/delegated-phone-server-offer-contract'
import type { MobilePairingOffer } from '../runtime-rpc-pairing-types'
import type { DeviceEntry } from './device-entry'
import {
  getDefaultPairingAddress,
  pinnedListenerAddress,
  type DefaultRouteInterfaceLookup
} from './network/pairing-network-interfaces'
import type { RuntimeRpcMobilePairing } from '../runtime-rpc-mobile-pairing'

// The phone confirms it right away; a leaked offer stops working soon after.
const DELEGATED_OFFER_TTL_MS = 10 * 60 * 1000

const NO_LAN_ROUTE_GUIDANCE =
  'This server only listens on itself, so your phone can’t reach it on your network. Open this server to your network.'

export async function createDelegatedPhoneServerOffer(
  server: Pick<
    RuntimeRpcMobilePairing,
    | 'createMobilePairingOffer'
    | 'getBoundWebSocketHost'
    | 'getDeviceRegistry'
    | 'discardPendingMobilePairingDevice'
  >,
  caller: DeviceEntry,
  lookup?: DefaultRouteInterfaceLookup
): Promise<DelegatedPhoneServerOfferResult> {
  // never widen for a phone. A direct route only when the listener already answers off this host.
  const bound = server.getBoundWebSocketHost()
  const address =
    bound !== null && pinnedListenerAddress(bound) !== null
      ? await getDefaultPairingAddress(bound, lookup)
      : null
  const offer = {
    address,
    name: caller.name,
    offerTtlMs: DELEGATED_OFFER_TTL_MS,
    createdByDeviceId: caller.deviceId,
    // The caller's reach, so this pairing never makes a restart bind every interface.
    reach: caller.pairingReach ?? 'network',
    exposure: 'as-bound'
  } as const
  const offered = await mintOffer(server, offer, address)
  // Revoked while the offer was minted: the cascade already ran and would never reach it.
  if (offered.available && !server.getDeviceRegistry()?.getDevice(caller.deviceId)) {
    server.discardPendingMobilePairingDevice(offered.deviceId)
    return { available: false, reason: 'revoked', guidance: 'This phone was unpaired.' }
  }
  return offered
}

async function mintOffer(
  server: Pick<RuntimeRpcMobilePairing, 'createMobilePairingOffer'>,
  offer: Omit<Parameters<RuntimeRpcMobilePairing['createMobilePairingOffer']>[0], 'connectionMode'>,
  address: string | null
): Promise<DelegatedPhoneServerOfferResult> {
  if (!address) {
    return {
      available: false,
      reason: 'no_route',
      guidance: NO_LAN_ROUTE_GUIDANCE
    }
  }
  return answer(await server.createMobilePairingOffer(offer))
}

function answer(offer: MobilePairingOffer): DelegatedPhoneServerOfferResult {
  if (!offer.available) {
    return { available: false, reason: offer.reason, guidance: offer.guidance }
  }
  return {
    available: true,
    pairingUrl: offer.pairingUrl,
    deviceId: offer.deviceId,
    connectionMode: offer.connectionMode
  }
}
