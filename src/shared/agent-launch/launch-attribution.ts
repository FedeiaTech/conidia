import { z } from 'zod'
import { lazyZodSchema } from '../schema/lazy-zod-schema'
import { WORKSPACE_SOURCE_VALUES } from '../workspace/creation/workspace-source'

// Wire names use product names (claude-code for the claude CLI); tuiAgentToAgentKind maps unknowns to other.
export const AGENT_KIND_VALUES = [
  'claude-code',
  'claude-agent-teams',
  'codebuddy',
  'openclaude',
  'codex',
  'autohand',
  'opencode',
  'opencode2',
  'mimo-code',
  'pi',
  'omp',
  'prime-agent',
  'qoder',
  'qoder-cn',
  'antigravity',
  'aider',
  'goose',
  'amp',
  'kilo',
  'kiro',
  'crush',
  'aug',
  'cline',
  'codebuff',
  'freebuff',
  'command-code',
  'continue',
  'cursor',
  'droid',
  'kimi',
  'mistral-vibe',
  'qwen-code',
  'rovo',
  'hermes',
  'openclaw',
  'copilot',
  'grok',
  'devin',
  'ante',
  'jcode',
  'trae',
  'muse',
  'dsh',
  'reasonix',
  'zcode',
  'other'
] as const
export const agentKindSchema = lazyZodSchema(() => z.enum(AGENT_KIND_VALUES))
export type AgentKind = z.infer<typeof agentKindSchema>

export const workspaceCreateErrorClassSchema = lazyZodSchema(() =>
  z.enum(['git_failed', 'path_collision', 'permission_denied', 'base_ref_missing', 'unknown'])
)
export type WorkspaceCreateErrorClass = z.infer<typeof workspaceCreateErrorClassSchema>

export const workspaceSourceSchema = lazyZodSchema(() => z.enum(WORKSPACE_SOURCE_VALUES))

export const launchSourceSchema = lazyZodSchema(() =>
  z.enum([
    'command_palette',
    'sidebar',
    'quick_command',
    'tab_bar_quick_launch',
    'task_page',
    'new_workspace_composer',
    'workspace_jump_palette',
    'shortcut',
    'onboarding',
    'diff_notes_send',
    'notes_send',
    'conflict_resolution',
    'source_control_recovery',
    'terminal_context_menu',
    'native_chat',
    'explain_commit',
    // Launches the host performs for a caller outside the desktop app.
    'cli',
    'mobile',
    'orchestration',
    'unknown'
  ])
)
export type LaunchSource = z.infer<typeof launchSourceSchema>

export const requestKindSchema = lazyZodSchema(() => z.enum(['new', 'resume', 'followup']))
export type RequestKind = z.infer<typeof requestKindSchema>

export type AddRepoExistingWorkspaceSource =
  | 'local_folder_picker'
  | 'runtime_server_path'
  | 'ssh_remote_path'
  | 'clone_url'
  | 'create_project'
