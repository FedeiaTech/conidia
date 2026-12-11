import {
  isConidiaSessionId,
  type ConidiaSessionId
} from '../../../../../shared/agent-session/identity/conidia-session-address'
import {
  clearedInto,
  readAgentSessionRecordStore,
  type AgentSessionRecordReader
} from './structured-session-lineage'

type ClearLineageReader = Pick<
  AgentSessionRecordReader,
  'listRecords' | 'lineageRevision' | 'listClearedFrom' | 'latestClearedFrom'
>

/** Address by the /clear root to preserve Runs and mail; without records, retain the supplied id. */
export function canonicalConidiaSessionId(
  conidiaSessionId: ConidiaSessionId,
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): ConidiaSessionId {
  return createCanonicalConidiaSessionResolver(store)(conidiaSessionId)
}

/** A chat row's Conidia session ID: its conversation's /clear root, from one lineage index. */
export function createChatConidiaSessionIdResolver(
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): (sessionId: string) => string {
  const root = createCanonicalConidiaSessionResolver(store)
  return (sessionId) => (isConidiaSessionId(sessionId) ? root(sessionId) : sessionId)
}

/** Clear edges per lineage revision: mail checks ask per message, and must not rescan every record each time. */
const clearEdgesByRevision = new WeakMap<object, ReadonlyMap<string, string>>()

export function createCanonicalConidiaSessionResolver(
  store: ClearLineageReader | null
): (id: ConidiaSessionId) => ConidiaSessionId {
  if (!store) {
    return (id) => id
  }
  if (store.latestClearedFrom) {
    return (id) =>
      canonicalConidiaSessionFromPredecessor(
        id,
        (session) => store.latestClearedFrom!(session) ?? undefined
      )
  }
  if (store.listClearedFrom) {
    return (id) =>
      canonicalConidiaSessionFromPredecessor(id, (session) => store.listClearedFrom!(session).at(-1))
  }
  const revision = store.lineageRevision?.()
  let clearedFrom = revision ? clearEdgesByRevision.get(revision) : undefined
  if (!clearedFrom) {
    const edges = new Map<string, string>()
    for (const record of store.listRecords()) {
      const next = clearedInto(record)
      if (next) {
        edges.set(next, record.sessionId)
      }
    }
    clearedFrom = edges
    if (revision) {
      clearEdgesByRevision.set(revision, edges)
    }
  }
  const edges = clearedFrom
  return (id) => canonicalConidiaSessionFromEdges(id, edges)
}

export function canonicalConidiaSessionFromEdges(
  conidiaSessionId: ConidiaSessionId,
  clearedFrom: ReadonlyMap<string, string>
): ConidiaSessionId {
  return canonicalConidiaSessionFromPredecessor(conidiaSessionId, (id) => clearedFrom.get(id))
}

function canonicalConidiaSessionFromPredecessor(
  conidiaSessionId: ConidiaSessionId,
  predecessor: (id: string) => string | undefined
): ConidiaSessionId {
  // The visited set bounds corrupt chains; valid clear lineage is acyclic.
  let root: string = conidiaSessionId
  const earlier = new Set([root])
  let prior = predecessor(root)
  while (prior && !earlier.has(prior)) {
    earlier.add(prior)
    root = prior
    prior = predecessor(root)
  }
  // Record ids are minted as Conidia session ids; one that is not cannot name the conversation.
  return isConidiaSessionId(root) ? root : conidiaSessionId
}
