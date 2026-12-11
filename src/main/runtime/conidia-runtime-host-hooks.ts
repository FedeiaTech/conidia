import type { AgentStatusOrchestrationContext } from '../../shared/agent-status/contracts/agent-status-types'
import { ConidiaRuntimeWithLinearCommands } from './integrations/linear/linear-commands'

/** What the structured chat host and automations ask of the runtime classes built on top of this one. */
export abstract class ConidiaRuntimeWithHostHooks extends ConidiaRuntimeWithLinearCommands {
  /** Set at construction (conidiad: as its account installs); a profile switch publishes another
   *  active profile while this store lives on. */
  protected servedConidiaProfileId: string | null = null

  serveConidiaProfile(profileId: string): void {
    this.servedConidiaProfileId = profileId
  }

  /** The scheduler's per-automation lane once automations bind to it; until then nothing runs there. */
  inAutomationLane: <T>(automationId: string, operation: () => Promise<T>) => Promise<T> = (
    _automationId,
    operation
  ) => operation()

  /** Each pane's Dispatch, as worktree ps reads it. */
  agentOrchestrationByPaneKey(): Record<string, AgentStatusOrchestrationContext> | undefined {
    return this.agentOrchestrationProjection.buildByPaneKey()
  }

  abstract ensureStructuredAgentSessionHost(): Promise<void>

  abstract isWorkspaceNotificationMuted(workspaceId: string): boolean

  abstract deleteAutomation(id: string): Promise<{ removed: boolean; id: string }>
}
