/** How this copy of Conidia was installed; decides the last step the user takes to delete the app. */
export type ConidiaUninstallInstallKind =
  | 'mac-app'
  | 'mac-homebrew'
  | 'windows-installer'
  | 'linux-appimage'
  | 'linux-package'
  | 'unknown'

/** One part of the cleanup, run in this order. */
export type ConidiaUninstallStep =
  | 'agent-hooks'
  | 'cli-command'
  | 'background-service'
  | 'hook-scripts'
  | 'ssh-hosts'
  | 'terminal-daemon'

export const CONIDIA_UNINSTALL_STEPS: readonly ConidiaUninstallStep[] = [
  'agent-hooks',
  'cli-command',
  'background-service',
  'hook-scripts',
  'ssh-hosts',
  // Last, so no other step depends on it; it ends the user's open terminals.
  'terminal-daemon'
]

/**
 * `kept-shared`: another Conidia build still uses it, so it stays.
 * `needs-user`: Conidia can't do it from here (an offline SSH host); the entry names what to run.
 */
export type ConidiaUninstallEntryState = 'present' | 'removed' | 'kept-shared' | 'needs-user' | 'error'

/** A file Conidia changes; `conidiaData` is set when it sits in Conidia's own data folder. */
export type ConidiaUninstallPath = {
  /** The full path, with the home folder shown as `~`. */
  path: string
  /** `relative` is the part after the account home or the data folder. */
  conidiaData: { kind: 'codex-account' | 'app-data'; relative: string } | null
}

export type ConidiaUninstallAgentEntry = {
  agent: string
  /** Every file Conidia changes or deletes for this agent. */
  paths: ConidiaUninstallPath[]
  state: ConidiaUninstallEntryState
  /** One short line, e.g. "Permission denied". */
  detail: string | null
}

export type ConidiaUninstallHostEntry = {
  hostId: string
  label: string
  connected: boolean
  state: ConidiaUninstallEntryState
  detail: string | null
}

export type ConidiaUninstallSimpleEntry = {
  /** What the row shows on the right: a path, a command name, or a service label. */
  location: string
  state: ConidiaUninstallEntryState
  detail: string | null
}

/** What would change, and after a step runs, what did. Steps with nothing to do are null or empty. */
export type ConidiaUninstallPlan = {
  installKind: ConidiaUninstallInstallKind
  agents: ConidiaUninstallAgentEntry[]
  cliCommand: (ConidiaUninstallSimpleEntry & { commandName: string }) | null
  backgroundService: ConidiaUninstallSimpleEntry | null
  hookScripts: ConidiaUninstallSimpleEntry | null
  hosts: ConidiaUninstallHostEntry[]
  /** This machine's terminal daemon, present only while one is running; stopping it ends open terminals. */
  terminalDaemon: ConidiaUninstallSimpleEntry | null
  /** Set when another Conidia build (stable, RC or dev) still uses the shared hooks. */
  otherConidiaBuildName: string | null
  /** The app bundle, AppImage or install folder to reveal, when there is one. */
  appPath: string | null
  /** The command that deletes the app when the OS needs one (Homebrew, apt, dnf). */
  removeAppCommand: string | null
}

export type ConidiaUninstallRunStepArgs = {
  step: ConidiaUninstallStep
  /** Retry only these agents or hosts. */
  only?: string[]
}

export type ConidiaUninstallFinishAction = 'quit' | 'reveal-app' | 'open-windows-uninstaller'
