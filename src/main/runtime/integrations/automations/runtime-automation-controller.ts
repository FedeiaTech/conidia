import { hostQualifiedRepoSelector } from '../../workspaces/catalog/runtime-repo-selector'
import { parseExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { AutomationService } from '../../../automations/automation-service'
import type {
  Automation,
  AutomationUpdateInput
} from '../../../../shared/automations/automation-definition'
import type { AutomationRun } from '../../../../shared/automations/history/automation-run'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { RuntimeStore } from '../../construction/runtime-store-contract'
import type {
  AutomationListParams,
  AutomationListResult
} from '../../../../shared/automations/ownership/automation-list-scope'
import type {
  AutomationOwnerFenceOperation,
  AutomationOwnerPrecondition,
  AutomationDestination,
  AutomationUpdatePreconditions
} from '../../../../shared/automations/ownership/automation-owner-precondition'
import { paginateAutomationRuns } from '../../../../shared/automations/history/automation-run-cursor'
import * as BatchUpdate from './runtime-automation-batch-update'
import type {
  RuntimeAutomationCreateInput,
  RuntimeAutomationUpdateInput
} from './runtime-automation-run-context'
import type { RuntimeAutomationTargetResolvers } from './runtime-automation-target'

export class RuntimeAutomationController {
  /** Null until the runtime starts automations. */
  service: AutomationService | null = null

  constructor(
    private readonly store: RuntimeStore | null,
    private readonly resolvers: RuntimeAutomationTargetResolvers
  ) {}

  setService(service: AutomationService): void {
    this.service = service
  }

  /** Completed automation run terminals no client used, closed before an update; 0 off-headless. */
  releaseFinishedRunTerminals(): Promise<number> {
    return this.service?.runTerminalRetention?.drain() ?? Promise.resolve(0)
  }

  /** Keep runtime-owned automation work ahead of queued external probes. */
  withExternalProbePriority<T>(run: () => T): T {
    const wrap = this.service?.externalProbePriority
    return wrap ? wrap(run) : run()
  }

  list(): Automation[] {
    if (!this.store?.listAutomations) {
      throw new Error('runtime_unavailable')
    }
    return this.store.listAutomations()
  }

  listRuns(automationId?: string) {
    if (!this.store?.listAutomationRuns) {
      throw new Error('runtime_unavailable')
    }
    return this.store.listAutomationRuns(automationId)
  }

  listRunsByAutomation(automationIds: readonly string[]) {
    if (!this.store?.listAutomationRunsByAutomation) {
      throw new Error('runtime_unavailable')
    }
    return this.store.listAutomationRunsByAutomation(automationIds)
  }

  listRunsPage(automationId?: string, limit?: number, cursor?: string) {
    if (this.store?.listAutomationRunsPage) {
      return this.store.listAutomationRunsPage(automationId, limit, cursor)
    }
    return paginateAutomationRuns(this.listRuns(automationId), limit, cursor)
  }

  listForScope(params: AutomationListParams = {}): AutomationListResult {
    if (!this.store?.listAutomationsForScope) {
      throw new Error('runtime_unavailable')
    }
    return this.store.listAutomationsForScope(params)
  }

  ownerPrecondition(id: string): AutomationOwnerPrecondition | null {
    return this.store?.automationOwnerPrecondition?.(id) ?? null
  }

  show(id: string): Automation {
    const automation = this.list().find((entry) => entry.id === id)
    if (!automation) {
      throw new Error('Automation not found.')
    }
    return automation
  }

  async create(
    input: RuntimeAutomationCreateInput,
    destination?: AutomationDestination,
    /** Runs after the target resolves, right before the write; a throw refuses it (a plugin
     *  creator that lost its approval meanwhile). */
    beforeWrite?: () => void
  ): Promise<Automation> {
    const store = this.store
    if (!store?.createAutomation) {
      throw new Error('runtime_unavailable')
    }
    const createAutomation = store.createAutomation.bind(store)
    const [{ resolveRuntimeAutomationTarget }, { assertAutomationRunContextMatchesTarget }] =
      await Promise.all([
        import('./runtime-automation-target'),
        import('./runtime-automation-run-context')
      ])
    const target = await resolveRuntimeAutomationTarget(this.resolvers, input)
    beforeWrite?.()
    assertAutomationRunContextMatchesTarget(input.runContext, target.repo)
    if (input.reuseSession && target.workspaceMode !== 'existing') {
      throw new Error('Session reuse requires an existing workspace target.')
    }
    const chosen = destination ?? input.destination
    const automation = createAutomation(
      {
        creationKey: input.creationKey,
        name: input.name,
        prompt: input.prompt,
        precheck: input.precheck,
        agentId: input.agentId,
        extraAgentArgs: input.extraAgentArgs,
        launchSetupPatch: input.launchSetupPatch,
        runContext: input.runContext,
        sourceContext: input.sourceContext,
        projectId: target.projectId,
        workspaceMode: target.workspaceMode,
        workspaceId: target.workspaceId,
        baseBranch: input.baseBranch,
        setupDecision: input.setupDecision,
        setupTrustHash: input.setupTrustHash,
        reuseSession: input.reuseSession,
        timezone: input.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
        timezoneExplicit: input.timezoneExplicit,
        rrule: input.rrule,
        dtstart: input.dtstart,
        enabled: input.enabled,
        missedRunGraceMinutes: input.missedRunGraceMinutes,
        createdBy: input.createdBy
      },
      { destination: chosen, resolvedRepo: target.repo ?? undefined }
    )
    await store.flushPendingOrThrowAsync?.({ drainToStableGeneration: false })
    return automation
  }

  async update(
    id: string,
    updates: RuntimeAutomationUpdateInput,
    options?: AutomationUpdatePreconditions
  ): Promise<Automation> {
    const store = this.store
    if (!store?.updateAutomation) {
      throw new Error('runtime_unavailable')
    }
    const updateAutomation = store.updateAutomation.bind(store)
    const current = this.show(id)
    const [
      { copyRuntimeAutomationPatchValues, hasRuntimeAutomationUpdateValue },
      { resolveRuntimeAutomationTarget },
      { assertAutomationRunContextMatchesTarget }
    ] = await Promise.all([
      import('./runtime-automation-update-value'),
      import('./runtime-automation-target'),
      import('./runtime-automation-run-context')
    ])
    const patch: AutomationUpdateInput = {}
    copyRuntimeAutomationPatchValues(updates, patch)
    const targetChanged =
      hasRuntimeAutomationUpdateValue(updates, 'repo') ||
      hasRuntimeAutomationUpdateValue(updates, 'workspace') ||
      hasRuntimeAutomationUpdateValue(updates, 'workspaceMode')
    let resolvedRepo: Repo | undefined
    if (targetChanged) {
      const target = await resolveRuntimeAutomationTarget(this.resolvers, updates, current)
      resolvedRepo = target.repo ?? undefined
      assertAutomationRunContextMatchesTarget(updates.runContext, target.repo)
      if (patch.reuseSession === true && target.workspaceMode !== 'existing') {
        throw new Error('Session reuse requires an existing workspace target.')
      }
      patch.projectId = target.projectId
      patch.workspaceMode = target.workspaceMode
      patch.workspaceId = target.workspaceId
      if (target.workspaceMode !== 'existing') {
        patch.reuseSession = false
      }
    }
    if (
      !targetChanged &&
      hasRuntimeAutomationUpdateValue(updates, 'runContext') &&
      current.projectId
    ) {
      const host = parseExecutionHostId(updates.runContext?.hostId ?? current.runContext?.hostId)
      const repo = await this.resolvers.showRepo(
        hostQualifiedRepoSelector(
          `id:${current.projectId}`,
          host?.kind === 'runtime' ? 'local' : host?.id
        )
      )
      assertAutomationRunContextMatchesTarget(updates.runContext, repo)
    }
    if (!targetChanged && patch.reuseSession && current.workspaceMode !== 'existing') {
      throw new Error('Session reuse requires an existing workspace target.')
    }
    const automation = updateAutomation(id, patch, {
      ...options,
      resolvedRepo
    })
    await store.flushPendingOrThrowAsync?.({ drainToStableGeneration: false })
    return automation
  }

  /** `update` for many automations with one store write and one flush; moves need `update`. */
  updateMany(entries: readonly BatchUpdate.RuntimeAutomationBatchUpdate[]) {
    return BatchUpdate.updateRuntimeAutomations(this.store, entries)
  }

  async delete(
    id: string,
    expectedOwner?: AutomationOwnerPrecondition
  ): Promise<{ removed: boolean; id: string }> {
    if (!this.store?.deleteAutomation) {
      throw new Error('runtime_unavailable')
    }
    this.show(id)
    this.store.deleteAutomation(id, expectedOwner ? { expectedOwner } : undefined)
    await this.store.flushPendingOrThrowAsync?.({ drainToStableGeneration: false })
    return { removed: true, id }
  }

  async runNow(id: string, expectedOwner?: AutomationOwnerPrecondition): Promise<AutomationRun> {
    if (!this.service) {
      throw new Error('runtime_unavailable')
    }
    const { runAutomationNowFenced } =
      await import('../../../automations/dispatch/refused-manual-run')
    return await runAutomationNowFenced({
      automationId: id,
      service: this.service,
      fence: () => this.assertOwner(id, expectedOwner, 'execute')
    })
  }

  assertOwner(
    id: string,
    expectedOwner: AutomationOwnerPrecondition | undefined,
    operation: AutomationOwnerFenceOperation
  ): void {
    if (!this.store?.assertAutomationOwnerFence) {
      if (expectedOwner) {
        throw new Error('runtime_unavailable')
      }
      return
    }
    this.store.assertAutomationOwnerFence({ id, expectedOwner, operation })
  }
}
