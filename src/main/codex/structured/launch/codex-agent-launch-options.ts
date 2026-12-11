// What an agent's Codex chat adds to a structured launch.
import type { ReadOnlySessionMode } from '../../../agent-tools/agent-look-around-policy'

export type CodexBotLaunchOptions = {
  /** Given to a new thread only: a resumed one keeps those it started with. */
  developerInstructions?: string
  /** An agent's look-around or tidy-up: the host answers its approvals by this mode. */
  readOnly?: ReadOnlySessionMode
  /** Read-only sessions' config: MCP servers, plugins and web search off. */
  threadConfig?: Record<string, unknown>
  /** The agent's linked-skills folder, an extra root Codex rereads as Conidia updates it;
   *  developerInstructions says how to use its skills. */
  linkedSkillsRoot?: string
  /** Codex turned the roots down, so the agent's turns list the skills, with paths, instead. */
  linkedSkillsRefused?: () => void
}
