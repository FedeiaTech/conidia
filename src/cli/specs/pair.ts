import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PAIR_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['pair'],
    summary:
      'Pair a phone or another Conidia with the Conidia already running here, without restarting it',
    usage:
      'conidia pair [--mobile] [--address <host>] [--grant-desktop-control] [--rotate] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'mobile', 'address', 'grant-desktop-control', 'rotate'],
    notes: [
      'Asks the Conidia running for this profile (desktop app, `conidia serve`, or its service) for a pairing offer. Nothing restarts and existing clients stay connected.',
      'Without --mobile it prints an access link for another Conidia (Settings → Remote Conidia Servers → Add Server). --mobile prints a QR code and link for Conidia Mobile.',
      '--address is the host or IP the client should dial, such as a Tailscale address. Without it Conidia picks this machine’s default LAN address.',
      'The first network pairing makes a loopback-only Conidia listen on every interface, as pairing from the desktop app does. A Conidia started on a fixed address (`conidia serve --bind`, or an SSH-managed server) keeps it; on loopback, phones pair only through an --address that forwards to it.',
      'Mobile pairing is LAN-only (same network or tailnet).',
      'An unused offer is reused until --rotate replaces it. After Conidia restarts it can’t be printed again, so a new one is made and the earlier link keeps working until --rotate. Clients that already paired keep their access.',
      'Use `conidia pair devices` to find the device ID and `conidia pair revoke <id>` to remove access.',
      "--grant-desktop-control lets Conidia drive this machine's desktop (conidia computer) for the paired Conidia. Off, Conidia won't do it for the client; anything with a terminal here can. It applies only to an access link, not to a phone.",
      'Paired clients and phones can’t create offers through Conidia, but anything with a terminal here can. Revoking a paired client also revokes links made from terminals it opened.'
    ],
    examples: [
      'conidia pair --mobile',
      'conidia pair --mobile --address 100.64.1.20',
      'conidia pair --address 100.64.1.20',
      'conidia pair --mobile --rotate --json'
    ]
  },
  {
    path: ['pair', 'devices'],
    summary: 'List paired devices and access links on this Conidia server',
    usage: 'conidia pair devices [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Run as the user running Conidia on the server. A paired connection cannot manage access.'
    ]
  },
  {
    path: ['pair', 'revoke'],
    summary: 'Revoke access for a device or access link by ID',
    usage: 'conidia pair revoke <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'device-id'],
    positionalArgs: ['device-id'],
    destructive: true,
    notes: [
      'Run as the user running Conidia on the server. Use an ID from `conidia pair devices`.',
      'Revocation immediately disconnects the device and revokes any links it created.'
    ]
  }
]
