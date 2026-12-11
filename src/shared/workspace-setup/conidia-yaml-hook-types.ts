export type SetupRunPolicy = 'ask' | 'run-by-default' | 'skip-by-default'
export type SetupAgentStartupPolicy = 'start-immediately' | 'wait-for-setup'
export type HookCommandSourcePolicy = 'shared-only' | 'local-only' | 'run-both'

export type ConidiaHooks = {
  scripts: {
    setup?: string // Runs after worktree is created
    archive?: string // Runs before worktree is archived
  }
  setupAgentStartupPolicy?: SetupAgentStartupPolicy
  issueCommand?: string // Shared default command for linked GitHub issues
  defaultTabs?: ConidiaDefaultTabTemplate[] // Terminal tabs to create once for a new worktree
  environmentRecipes?: ConidiaVmRecipe[] // Project-scoped per-workspace environment recipes
  environmentRecipeDiagnostics?: ConidiaVmRecipeDiagnostic[] // Non-fatal validation issues from environmentRecipes
  worktree?: ConidiaWorktreeDefaults // Project-scoped defaults applied when a worktree is created
}

export type ConidiaWorktreeDefaults = {
  // Share large rebuildable directories such as node_modules across worktrees instead of copying installs.
  sharedDirectories?: string[]
}

export type ConidiaDefaultTabTemplate = {
  title?: string
  color?: string
  command?: string
}

export type EphemeralVmCheckoutMode = 'conidia-worktree' | 'provisioned-root'

export type ConidiaVmRecipe = {
  id: string
  name: string
  create: string
  checkoutMode?: EphemeralVmCheckoutMode
  description?: string
  suspend?: string
  resume?: string
  destroy?: string
  destroyDisabled?: boolean
  // Per-mode wall-clock limits; conidia.yaml accepts one number for every mode or a per-mode map.
  timeoutSeconds?: ConidiaVmRecipeTimeoutSeconds
  // Opt-in allowlist of Conidia's environment variables the scripts receive (plus a safe base set).
  // Omitted means scripts inherit the full environment.
  passEnv?: string[]
}

export type ConidiaVmRecipeLifecycleMode = 'create' | 'suspend' | 'resume' | 'destroy'

export type ConidiaVmRecipeTimeoutSeconds = Partial<Record<ConidiaVmRecipeLifecycleMode, number>>

export type ConidiaVmRecipeDiagnostic = {
  index: number
  field?: string
  message: string
}

export type RepoHookSettings = {
  // Retain the old hook-UI mode so persisted state reads without migration.
  mode: 'auto' | 'override'
  setupRunPolicy?: SetupRunPolicy
  setupAgentStartupPolicy?: SetupAgentStartupPolicy
  commandSourcePolicy?: HookCommandSourcePolicy
  scripts: {
    setup: string
    archive: string
  }
}

export type PersistedTrustedConidiaHookEntry = {
  contentHash: string
  approvedAt: number
  /** Earlier approvals, newest first, so switching between branches' scripts doesn't re-prompt. */
  previousContentHashes?: string[]
}

export type PersistedTrustedConidiaHookRepo = {
  all?: {
    approvedAt: number
  }
  setup?: PersistedTrustedConidiaHookEntry
  archive?: PersistedTrustedConidiaHookEntry
  issueCommand?: PersistedTrustedConidiaHookEntry
  vmRecipe?: PersistedTrustedConidiaHookEntry
}

export type PersistedTrustedConidiaHooks = Record<string, PersistedTrustedConidiaHookRepo>
