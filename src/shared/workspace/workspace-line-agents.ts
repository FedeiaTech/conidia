/** Agent kinds a workspace line shows by logo before "+N". */
export const WORKSPACE_LINE_AGENT_KINDS = 2
/** A workspace line's logos overlap as a small stack: each logo's size, how far the next one starts, and the clear gap between them. */
export const WORKSPACE_LINE_LOGO = { size: 12, step: 8, gap: 1.5 } as const

/** A workspace line's agents: a logo per kind, then "+N" for the agents of kinds left out. */
export type WorkspaceLineAgent = {
  /** Kinds by how many of its agents run them, first seen on a tie; unknown when none is identified. */
  agentTypes: string[]
  /** Its agents whose kind has no logo. */
  others: number
  /** One of those others is waiting on the owner. */
  othersNeedYou: boolean
}

type LineAgentInput = { agentType: string | null | undefined; subagent: boolean; state: string }

const needsYou = (agent: LineAgentInput): boolean =>
  agent.state === 'blocked' || agent.state === 'waiting'

const kindOf = (agent: LineAgentInput): string =>
  agent.agentType && agent.agentType !== 'unknown' ? agent.agentType : 'unknown'

/** Top-level agents only: a subagent works for its parent. Null when no agent works there. */
export function workspaceLineAgent(agents: readonly LineAgentInput[]): WorkspaceLineAgent | null {
  const own = agents.filter((agent) => !agent.subagent)
  if (own.length === 0) {
    return null
  }
  const counts = new Map<string, number>()
  for (const agent of own) {
    const kind = kindOf(agent)
    if (kind !== 'unknown') {
      counts.set(kind, (counts.get(kind) ?? 0) + 1)
    }
  }
  // Stable sort keeps first-seen order on a tie.
  const kinds = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)!)
  const agentTypes = kinds.length > 0 ? kinds.slice(0, WORKSPACE_LINE_AGENT_KINDS) : ['unknown']
  const others = own.filter((agent) => !agentTypes.includes(kindOf(agent)))
  return { agentTypes, others: others.length, othersNeedYou: others.some(needsYou) }
}
