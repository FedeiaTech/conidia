// Connect for a tool Conidia signs in to: Conidia's own page on 127.0.0.1 waits for the browser, one
// attempt per agent and tool at a time, and says "Signed in" only once the tokens are stored.
import { resolve } from 'node:path'
import type {
  AgentToolSignInFailure,
  AgentToolSignInProblem,
  AgentToolSignInProgress
} from '../../../shared/agent-tool-sign-in'
import { commitAgentToolOAuth, readAgentToolOAuth } from '../agent-tool-credentials'
import { onAgentToolCredentialEnded } from '../agent-tool-credential-ended'
import { serveLoopbackCallback } from './loopback-callback'
import { conidiaCallbackOutcome, conidiaCallbackReceivedPage } from './sign-in-callback-page'
import {
  ATTEMPT_TTL_MS,
  AgentToolSignInError,
  inTransaction,
  keyOf,
  type AgentToolOAuthKey
} from './agent-tool-oauth'
import { beginAgentToolSignIn, type AgentToolSignInAttempt } from './agent-tool-oauth-sign-in'
import {
  getAgentToolSignInBrowser,
  setAgentToolSignInBrowser
} from './agent-tool-sign-in-browser-slot'

export { setAgentToolSignInBrowser }

export const AGENT_TOOL_CALLBACK_PATH = '/callback'

export type AgentToolSignInFlow = {
  controller: AbortController
  progress: AgentToolSignInProgress
  /** The code exchange is running: the commit it makes ends the old sign-in, not this attempt. */
  completing: boolean
}

// The latest Connect per agent and tool, kept after it ends so a row can show how it went.
const flows = new Map<string, AgentToolSignInFlow>()
const flowKey = (key: AgentToolOAuthKey): string => keyOf({ ...key, folder: resolve(key.folder) })

// A removed tool, a deleted agent or a sign-out ends its Connect; a finished one is forgotten.
onAgentToolCredentialEnded((ended) => {
  const id = flowKey(ended)
  const flow = flows.get(id)
  if (flow && !flow.completing) {
    flow.controller.abort(new AgentToolSignInError('no-tool'))
    flows.delete(id)
  }
})

/** The tool's one open sign-in, from this computer or any device: the newest start ends the last. */
export function claimAgentToolSignIn(key: AgentToolOAuthKey): AgentToolSignInFlow {
  const id = flowKey(key)
  flows.get(id)?.controller.abort(new AgentToolSignInError('superseded'))
  const flow: AgentToolSignInFlow = {
    controller: new AbortController(),
    progress: { state: 'idle' },
    completing: false
  }
  flows.set(id, flow)
  return flow
}

const FLOW_ERRORS = {
  timeout: 'expired',
  cancelled: 'cancelled',
  unavailable: 'unavailable',
  failed: 'refused'
} satisfies Record<string, AgentToolSignInFailure>

export const failureOf = (error: unknown): AgentToolSignInFailure => {
  if (error instanceof AgentToolSignInError) {
    return error.code
  }
  const message = error instanceof Error ? error.message : ''
  return Object.values(FLOW_ERRORS).find((code) => code === message) ?? 'unavailable'
}

const FAILED_LINES: Partial<Record<AgentToolSignInFailure, string>> = {
  denied: 'Access wasn’t allowed. You can close this tab.',
  expired: 'This sign-in expired. Start again in Conidia.'
}

/**
 * Spends `attempt` on a returned query, marking `flow` as exchanging meanwhile (its commit ends the
 * old sign-in, not this attempt). Resolves with why it failed, or null once the tokens are stored.
 */
export async function completeFlowSignIn(
  flow: AgentToolSignInFlow,
  attempt: AgentToolSignInAttempt,
  query: URLSearchParams
): Promise<AgentToolSignInFailure | null> {
  flow.completing = true
  try {
    await attempt.completeFromCallback(query)
    flow.progress = { state: 'done' }
    return null
  } catch (error) {
    const { signal } = flow.controller
    const code = signal.aborted ? endedBy(signal) : failureOf(error)
    flow.progress = { state: 'failed', code }
    return code
  } finally {
    flow.completing = false
  }
}

/** The page's second part, after the exchange: "Signed in" only once the tokens are stored. */
function outcomePage(failure: AgentToolSignInFailure | null): string {
  return failure
    ? conidiaCallbackOutcome({
        ok: false,
        heading: 'Couldn’t sign in',
        line: FAILED_LINES[failure] ?? 'Return to Conidia and try again.'
      })
    : conidiaCallbackOutcome({
        ok: true,
        heading: 'Signed in',
        line: 'You can close this tab and return to Conidia.'
      })
}

/**
 * Keeps why the tool's sign-in couldn't start, or clears it, while `flow` is still the tool's latest
 * Connect and the sign-in is still the one it began on: a cancelled, replaced or signed-out attempt
 * leaves the status alone. Only the status field changes, so a refresh under way keeps its tokens.
 */
function keepProblem(
  key: AgentToolOAuthKey,
  flow: AgentToolSignInFlow,
  started: { url: string; grant: number },
  problem: AgentToolSignInProblem | undefined
): Promise<void> {
  return inTransaction(key, () => {
    if (!flow.controller.signal.aborted && flows.get(flowKey(key)) === flow) {
      commitAgentToolOAuth(
        key.folder,
        key.credentialId,
        (current) => {
          if (
            !current ||
            current.url !== started.url ||
            current.grant !== started.grant ||
            current.record.problem === problem
          ) {
            return undefined
          }
          const { problem: _old, ...record } = current.record
          return { ...current, record: problem ? { ...record, problem } : record }
        },
        { statusOnly: true }
      )
    }
  })
}

export const agentToolRedirectUri = (port: number): string =>
  `http://127.0.0.1:${port}${AGENT_TOOL_CALLBACK_PATH}`

/**
 * Begins `flow`'s attempt for `redirectUri`, keeping why it couldn't start on the tool's status, or
 * clearing that once it does. Throws `AgentToolSignInError`; an ended flow throws why it ended.
 */
export async function beginFlowSignIn(
  key: AgentToolOAuthKey,
  flow: AgentToolSignInFlow,
  begun: { url: string; grant: number },
  redirectUri: string
): Promise<AgentToolSignInAttempt> {
  const { signal } = flow.controller
  const attempt = await beginAgentToolSignIn(key, { redirectUri, signal }).catch(
    async (error: unknown) => {
      const code = signal.aborted ? endedBy(signal) : failureOf(error)
      if (code === 'unsupported' || code === 'unavailable') {
        await keepProblem(key, flow, begun, code === 'unsupported' ? 'unsupported' : 'unreachable')
      }
      throw new AgentToolSignInError(code)
    }
  )
  await keepProblem(key, flow, begun, undefined)
  if (signal.aborted) {
    attempt.cancel()
    throw new AgentToolSignInError(endedBy(signal))
  }
  flow.progress = {
    state: 'waiting',
    attemptId: attempt.id,
    authorizationOrigin: new URL(attempt.authorizationUrl).origin,
    expiresAt: attempt.expiresAt
  }
  return attempt
}

/** Why a flow's signal ended it: replaced, its tool gone, expired, or (no reason) cancelled. */
export const endedBy = (signal: AbortSignal): AgentToolSignInFailure =>
  signal.reason instanceof AgentToolSignInError ? signal.reason.code : 'cancelled'

/**
 * Serves `flow`'s return on this host's 127.0.0.1 and begins its attempt for that address; answers
 * once the page is ready to open. The listener holds its page until `finish` settles, closes at the
 * deadline or when the flow ends, and never reserves its port as Conidia's, so a page Conidia's browser
 * routes to this host from another device reaches it. Throws `AgentToolSignInError`.
 */
export async function serveFlowSignIn(
  key: AgentToolOAuthKey,
  flow: AgentToolSignInFlow,
  entry: { url: string; grant: number },
  finish: (
    attempt: AgentToolSignInAttempt,
    query: URLSearchParams
  ) => Promise<AgentToolSignInFailure | null>
): Promise<AgentToolSignInAttempt> {
  let attempt: AgentToolSignInAttempt | null = null
  const { signal } = flow.controller
  signal.addEventListener('abort', () => attempt?.cancel(), { once: true })
  const opened = Promise.withResolvers<AgentToolSignInAttempt>()
  const returned = serveLoopbackCallback<URLSearchParams>({
    path: AGENT_TOOL_CALLBACK_PATH,
    timeoutMs: ATTEMPT_TTL_MS,
    errors: FLOW_ERRORS,
    signal,
    // Only this attempt's `state` is its return; any other hit ends nothing.
    read: (url) =>
      attempt?.owns(url.searchParams)
        ? { kind: 'accept', value: url.searchParams }
        : { kind: 'stray', message: 'Nothing to finish here. Return to Conidia.' },
    successPage: {
      received: conidiaCallbackReceivedPage(),
      finish: async (query) => outcomePage(await finish(attempt!, query))
    },
    onListening: async (port) => {
      attempt = await beginFlowSignIn(key, flow, entry, agentToolRedirectUri(port))
      opened.resolve(attempt)
    }
  })
  returned.catch((error: unknown) => {
    if (flow.progress.state !== 'done' && flow.progress.state !== 'failed') {
      flow.progress = { state: 'failed', code: failureOf(error) }
    }
  })
  const ready = await Promise.race([opened.promise, returned.then(() => null)]).catch(
    (error: unknown) => {
      throw new AgentToolSignInError(failureOf(error))
    }
  )
  if (!ready) {
    throw new AgentToolSignInError('refused')
  }
  return ready
}

/**
 * Starts a sign-in to the tool in the desktop browser; any earlier Connect for it ends. Answers
 * once the browser is open. Throws `AgentToolSignInError`.
 */
export async function connectAgentToolSignIn(
  key: AgentToolOAuthKey
): Promise<{ attemptId: string; authorizationOrigin: string }> {
  const open = getAgentToolSignInBrowser()
  if (!open) {
    throw new AgentToolSignInError('desktop-only')
  }
  const entry = readAgentToolOAuth(key.folder, key.credentialId)
  if (!entry) {
    throw new AgentToolSignInError('no-tool')
  }
  const flow = claimAgentToolSignIn(key)
  const attempt = await serveFlowSignIn(key, flow, entry, (begun, query) =>
    completeFlowSignIn(flow, begun, query)
  )
  try {
    await open(attempt.authorizationUrl)
  } catch (error) {
    flow.controller.abort()
    throw new AgentToolSignInError(failureOf(error))
  }
  return { attemptId: attempt.id, authorizationOrigin: new URL(attempt.authorizationUrl).origin }
}

/** How the tool's latest Connect stands; idle when none ran since Conidia started. */
export function agentToolSignInProgress(key: AgentToolOAuthKey): AgentToolSignInProgress {
  return flows.get(flowKey(key))?.progress ?? { state: 'idle' }
}

/** Ends the tool's Connect if it still waits on the browser. */
export function cancelAgentToolSignIn(key: AgentToolOAuthKey, attemptId?: string): void {
  const flow = flows.get(flowKey(key))
  if (
    flow &&
    !flow.completing &&
    (attemptId === undefined ||
      (flow.progress.state === 'waiting' && flow.progress.attemptId === attemptId))
  ) {
    flow.controller.abort()
  }
}
