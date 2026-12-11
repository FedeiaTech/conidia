import type { OrchestrationEntryCaller } from '../../../../../orchestration/addressing/orchestration-caller-identity'
import type { OrchestrationDb } from '../../../../../orchestration/db/orchestration-db'
import { resolveDispatchCreator } from '../../runs/dispatch-creator'
import {
  decideWorkerStartMode,
  readWorkerStartModeSettings
} from '../../structured-workers/orchestration-worker-start-mode'

/** Workers started from a persistent agent's home, and every worker under them at any depth, start
 *  as chats: the home's own chats start the lineage, and each worker passes its Dispatch's stamp on. */
export function startsInChatLineage(
  runtime: Parameters<typeof resolveDispatchCreator>[0],
  db: OrchestrationDb,
  params: { from?: string; retryOf?: string; chatLineage?: true },
  caller: OrchestrationEntryCaller | undefined,
  followUpOf?: string
): boolean {
  // A paired Conidia's start continues its lineage here; nobody else can claim one.
  if (params.chatLineage === true && caller?.kind === 'peer') {
    return true
  }
  // A retry or follow-up of a lineage worker stays in it, whoever sends it.
  const earlier = [params.retryOf, followUpOf].filter((id): id is string => Boolean(id))
  if (earlier.some((id) => db.getDispatchContextById(id)?.chat_lineage === 1)) {
    return true
  }
  return db.creatorStartsChatWorkers(resolveDispatchCreator(runtime, params.from, caller))
}

/** The start's mode: the host's settings, unless the caller's lineage starts its workers as chats. */
export function decideStartMode(
  runtime: Parameters<typeof startsInChatLineage>[0] &
    Parameters<typeof readWorkerStartModeSettings>[0],
  db: OrchestrationDb,
  params: Parameters<typeof decideWorkerStartMode>[0]['params'] & {
    from?: string
    retryOf?: string
    chatLineage?: true
  },
  caller: OrchestrationEntryCaller | undefined,
  followUp: { of: string } | undefined
): { mode: ReturnType<typeof decideWorkerStartMode>; chatLineage: boolean } {
  const chatLineage = startsInChatLineage(runtime, db, params, caller, followUp?.of)
  const settings = readWorkerStartModeSettings(runtime)
  return { mode: decideWorkerStartMode({ params, settings, chatLineage }), chatLineage }
}

/** A configured alias resolves to its agent after the start's mode was decided: a lineage start
 *  decides again for the agent it names, so an alias of a chat-capable agent still starts a chat. */
export function lineageModeForResolvedAgent(
  runtime: Parameters<typeof readWorkerStartModeSettings>[0],
  decided: ReturnType<typeof decideWorkerStartMode>,
  start: {
    chatLineage?: boolean
    params: Parameters<typeof decideWorkerStartMode>[0]['params']
    agent: string | undefined
  }
): ReturnType<typeof decideWorkerStartMode> {
  if (!start.chatLineage || !start.agent || start.agent === start.params.agent) {
    return decided
  }
  return decideWorkerStartMode({
    params: { ...start.params, agent: start.agent },
    settings: readWorkerStartModeSettings(runtime),
    chatLineage: true
  })
}
