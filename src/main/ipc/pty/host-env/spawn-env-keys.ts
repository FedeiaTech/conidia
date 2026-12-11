import { CONIDIA_AGENT_SESSION_ID_ENV } from '../../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { CLAUDE_HOOK_PLUGIN_DIR_ENV } from '../../../../shared/agent-hook-listener/providers/claude/claude-hook-plugin'
import { CONIDIA_STRUCTURED_SESSION_ENV } from '../../../../shared/agent-launch/environment/structured-session-marker'
import {
  CONIDIA_SCRUB_SAFE_LAUNCH_ENV,
  CONIDIA_SCRUB_SAFE_PANE_ENV
} from '../../../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'

export const AGENT_HOOK_RUNTIME_ENV_KEYS = [
  'CONIDIA_AGENT_HOOK_PORT',
  'CONIDIA_AGENT_HOOK_TOKEN',
  'CONIDIA_AGENT_HOOK_ENV',
  'CONIDIA_AGENT_HOOK_VERSION',
  'CONIDIA_AGENT_HOOK_TRANSPORT',
  'CONIDIA_AGENT_HOOK_ENDPOINT',
  CLAUDE_HOOK_PLUGIN_DIR_ENV,
  // Remove the reverted inherited path still present in older PTYs.
  'CONIDIA_CLAUDE_AGENT_STATUS_SETTINGS'
] as const

export const AGENT_PANE_HOOK_ENV_KEYS = [
  'CONIDIA_PANE_KEY',
  'CONIDIA_TAB_ID',
  'CONIDIA_WORKTREE_ID',
  'CONIDIA_AGENT_LAUNCH_TOKEN',
  CONIDIA_SCRUB_SAFE_PANE_ENV,
  CONIDIA_SCRUB_SAFE_LAUNCH_ENV,
  ...AGENT_HOOK_RUNTIME_ENV_KEYS
] as const

// Inherited structured-session IDs would make every pane claim the parent orchestration caller.
export const CONIDIA_AGENT_SESSION_CALLER_ENV_KEYS = [
  CONIDIA_AGENT_SESSION_ID_ENV,
  CONIDIA_STRUCTURED_SESSION_ENV
] as const
