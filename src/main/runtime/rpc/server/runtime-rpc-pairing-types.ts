import type { ConidiaRuntimeService } from '../../conidia-runtime'
import type { RpcAnyMethodDeclaration } from '../core'
import type { DeviceRegistry } from './pairing/device-registry'
import type { E2EEKeypair } from './pairing/e2ee-keypair'
import type { ServeNetworkSourceOptions } from './serve-network-source-policy'
import type { MobilePairingConnectionMode } from '../../../../shared/remote-runtime/pairing/mobile-pairing-connection-mode'
import type { PairingOfferUnavailableReason } from '../../../../shared/remote-runtime/conidiad-distribution/conidiad-health-types'

export const DEFAULT_WS_PORT = 6768

// Unpaired desktop starts on loopback; explicit network pairing or serve may expose interfaces.
export const WS_BIND_HOST_LOOPBACK = '127.0.0.1'
export const WS_BIND_HOST_ALL_INTERFACES = '0.0.0.0'

// Bracket IPv6 or new URL cannot parse the advertised endpoint.
export function formatWsEndpoint(host: string, port: number): string {
  return `ws://${host.includes(':') ? `[${host}]` : host}:${port}`
}

export type ConidiaRuntimeRpcServerOptions = {
  runtime: ConidiaRuntimeService
  userDataPath: string
  pid?: number
  platform?: NodeJS.Platform
  enableWebSocket?: boolean
  wsPort?: number
  // Explicit serve pins precede persisted fallback ports.
  preferPinnedWsPort?: boolean
  // Strict port pins refuse occupied ports instead of silently moving.
  requirePinnedWsPort?: boolean
  // Only explicit serve opt-in and E2E expose at startup; desktop widens when network pairing requires it.
  exposeNetworkByDefault?: boolean
  /** Explicit address pins govern the whole process: override startup exposure and reconnect defaults, and refuse pairing-time widening. Loopback must survive pairing and restart. */
  pinnedBindHost?: string
  // `conidia serve` only: refuse public source addresses unless allowed (desktop listeners never filter).
  serveNetworkSources?: ServeNetworkSourceOptions
  onRemoteRuntimeClientReady?: {
    notify: () => void
    includeForwardedPairings: boolean
  }
  webClientRoot?: string
  // Test-only timing overrides; production keeps design §3.1 defaults.
  keepaliveIntervalMs?: number
  longPollCap?: number
  /** An update candidate binds its endpoints but answers nothing until `openCommittedAdmission`. */
  fenceUntilCommitted?: boolean
  // Why: test-only override for the ownership reclaim cadence.
  metadataOwnershipPollMs?: number
  // Why: tests may inject inert protocol stages before production authorization registers them.
  methods?: readonly RpcAnyMethodDeclaration[]
}

export type { PairingOfferUnavailableReason }

export type PairingOfferUnavailable = {
  available: false
  reason: PairingOfferUnavailableReason
  guidance: string
  /** Present when an Anywhere mint refused to silently fall back to LAN-only. */
}

export type MobilePairingOfferAvailable = {
  available: true
  pairingUrl: string
  endpoint: string
  deviceId: string
  webClientUrl: string | null
  /** Null when the offer stays valid until scanned. */
  offerExpiresAt: number | null
  /** Mode the offer actually encodes. */
  connectionMode: MobilePairingConnectionMode
}

export type MobilePairingOffer = PairingOfferUnavailable | MobilePairingOfferAvailable

export type PairingIdentityInitialization =
  | { ok: true; deviceRegistry: DeviceRegistry; e2eeKeypair: E2EEKeypair }
  | { ok: false; failure: PairingOfferUnavailable }

export function pairingUnavailable(
  reason: PairingOfferUnavailableReason,
  guidance: string
): PairingOfferUnavailable {
  return { available: false, reason, guidance }
}

export const DEVICE_REGISTRY_UNAVAILABLE_GUIDANCE =
  'The pairing registry is unavailable. Verify that the Conidia data directory is writable.'
export const E2EE_KEY_UNAVAILABLE_GUIDANCE =
  'The E2EE identity is unavailable. Verify that the Conidia data directory is writable.'

// Keepalive counts as traffic at both ends so long polls survive 30s/60s idle limits (design §3.1).

export function createWebClientUrl(endpoint: string, pairingUrl: string): string {
  const url = new URL(endpoint)
  url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
  url.pathname = webClientPathForEndpoint(url.pathname)
  url.search = ''
  // Credential-bearing pairing fragments stay out of proxy logs and Referer headers.
  url.hash = `pairing=${encodeURIComponent(pairingUrl)}`
  return url.toString()
}

export function webClientPathForEndpoint(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/web-index.html'
  }
  return `${pathname.replace(/\/$/, '')}/web-index.html`
}
