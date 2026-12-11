import type { StatusBarItem } from '../../../shared/ui-chrome/ui-chrome-types'

/** Every usage meter on the status bar. The shipped default hides them, so policy tests opt in. */
export const USAGE_STATUS_BAR_ITEMS: StatusBarItem[] = [
  'claude',
  'codex',
  'antigravity',
  'opencode-go',
  'kimi',
  'minimax',
  'grok',
  'cursor',
  'copilot',
  'zcode',
  'muse',
  'deepseek'
]
