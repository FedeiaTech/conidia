import type { CommandSpec } from '../discovery/command-spec'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

const SELECTOR_NOTE =
  '--environment names a managed Conidia server this machine deployed over SSH (see `conidia environment list`); it is a selector here, not a routing flag.'
const DESKTOP_NOTE =
  'Runs on this machine’s Conidia desktop app, the same action as Settings > Conidia on your SSH hosts. A runtime without the SSH registry (headless `conidia serve`) refuses it.'

export const MANAGED_SERVER_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['environment', 'status'],
    summary: 'Show a managed Conidia server’s active version, terminals and pending work',
    usage: 'conidia environment status --environment <selector> [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment'],
    notes: [SELECTOR_NOTE, DESKTOP_NOTE],
    examples: ['conidia environment status --environment build-box']
  },
  {
    path: ['environment', 'update'],
    summary: 'Update a managed Conidia server to this build’s version',
    usage: 'conidia environment update --environment <selector> [--force [--yes]] [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment', 'force', 'yes'],
    notes: [
      'Without --force, an update that would restart over running terminals is deferred and reported, not applied.',
      'When the server cannot count its terminals, --force alone still defers. --force --yes goes ahead only if no terminal daemon is running, and terminals the server runs itself end, the same as Update anyway in Settings > Conidia on your SSH hosts.',
      SELECTOR_NOTE,
      DESKTOP_NOTE
    ],
    examples: ['conidia environment update --environment build-box']
  },
  {
    path: ['environment', 'rollback'],
    destructive: true,
    summary: 'Roll a managed Conidia server back to its previous version',
    usage: 'conidia environment rollback --environment <selector> [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment'],
    notes: [SELECTOR_NOTE, DESKTOP_NOTE]
  },
  {
    path: ['environment', 'recover'],
    summary: 'Finish or undo a managed Conidia server’s interrupted update, rollback or stop',
    usage:
      'conidia environment recover --environment <selector> [--accept-changed-state --yes] [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment', 'accept-changed-state', 'yes'],
    notes: [
      'When a rejected build changed profile state, recover refuses rather than restart the previous build over it. --accept-changed-state --yes restores the prelaunch snapshot instead, the same as Restore in Settings > Conidia on your SSH hosts; what the rejected build changed is discarded.',
      SELECTOR_NOTE,
      DESKTOP_NOTE
    ],
    examples: [
      'conidia environment recover --environment build-box',
      'conidia environment recover --environment build-box --accept-changed-state --yes'
    ]
  },
  {
    path: ['environment', 'stop'],
    destructive: true,
    summary: 'Stop a managed Conidia server and unlink it from this machine (decommission)',
    usage: 'conidia environment stop --environment <selector> --yes [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment', 'yes'],
    notes: [
      'Stops conidiad on the SSH host and, once the host proves it exited, removes the server from this machine and disconnects the host. Its terminals end. Connecting the host again sets up a new server. Requires --yes.',
      'If the host cannot prove conidiad exited, the server stays linked and the refusal says why; nothing is removed on a guess. For a host that is gone for good, use `conidia environment forget`.',
      'If this server is the default host for new projects, choose another one first. `conidia environment cancel-stop` withdraws a stop conidiad has not acted on yet.',
      SELECTOR_NOTE,
      DESKTOP_NOTE
    ],
    examples: ['conidia environment stop --environment build-box --yes']
  },
  {
    path: ['environment', 'forget'],
    destructive: true,
    summary: 'Unlink a managed Conidia server (SSH or WSL host) without stopping it',
    usage: 'conidia environment forget --environment <selector> --yes [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment', 'yes'],
    notes: [
      'Removes the server from this machine without contacting its host, so the SSH host can then be removed. Use it when the host was deleted or can never be reached again. Requires --yes.',
      'For a WSL host, removes the host from this machine without contacting its distro, for example when Conidia can no longer reach its server there.',
      'Nothing on the host is stopped: if it comes back, conidiad may still be running there.',
      'The SSH host is left disconnected, since no Conidia server serves it any more. Connecting it again (Connect in Conidia) sets its server up again, relinking one still running there.',
      SELECTOR_NOTE,
      DESKTOP_NOTE
    ],
    examples: ['conidia environment forget --environment build-box --yes']
  },
  {
    path: ['environment', 'cancel-stop'],
    summary: 'Withdraw a managed Conidia server stop that conidiad has not acted on yet',
    usage: 'conidia environment cancel-stop --environment <selector> [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS, 'environment'],
    notes: [SELECTOR_NOTE, DESKTOP_NOTE]
  }
]
