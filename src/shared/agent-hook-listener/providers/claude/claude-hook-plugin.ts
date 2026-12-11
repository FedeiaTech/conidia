/** Conidia's Claude status hooks as a plugin folder, for a Claude whose config folder Conidia never hooked. */
export const CLAUDE_HOOK_PLUGIN_DIR_ENV = 'CONIDIA_CLAUDE_HOOK_PLUGIN_DIR'

export const CLAUDE_HOOK_PLUGIN_NAME = 'conidia-status-hooks'

// Base64 of the fixed `$ProgressPreference='SilentlyContinue'; ` lead every Conidia -EncodedCommand hook starts with.
const CONIDIA_ENCODED_HOOK_LEAD =
  'JABQAHIAbwBnAHIAZQBzAHMAUAByAGUAZgBlAHIAZQBuAGMAZQA9ACcAUwBpAGwAZQBuAHQAbAB5AEMAbwBuAHQAaQBuAHUAZQAnADsA'

/** Matches any Conidia-managed hook command in a settings file: script paths with either separator (JSON-escaped), the native .exe, encoded PowerShell. */
export const CLAUDE_MANAGED_HOOK_COMMAND_PATTERN = String.raw`\.conidia.{1,2}agent-hooks|conidia-agent-hook\.exe|-EncodedCommand ${CONIDIA_ENCODED_HOOK_LEAD}`
