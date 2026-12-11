// A tool's editor draft: the desktop's Edit tool dialog and the phone's Edit page fill and save it alike.
import { createNonSecureContextUuid as createUuid } from '../identifiers/non-secure-context-uuid'
import {
  agentToolInputError,
  agentToolUrlOrigin,
  type AgentToolInput,
  type AgentToolDetails,
  type AgentToolServer
} from '../agent-tools'
import type { CopyTranslate } from '../i18n/english-translate'
import { agentFailure, agentFailureText } from './agent-failure-copy'

export type SecretDraft = { id: string; key: string; value: string; configured: boolean }
export type AgentToolDraft = {
  name: string
  mode: 'url' | 'command'
  url: string
  command: string
  args: { id: string; value: string }[]
  headers: SecretDraft[]
  env: SecretDraft[]
}
export const emptyAgentToolDraft = (): AgentToolDraft => ({
  name: '',
  mode: 'url',
  url: '',
  command: '',
  args: [],
  headers: [],
  env: []
})
export function draftFromServer(
  server: AgentToolServer | AgentToolDetails['server']
): AgentToolDraft {
  const draft = { ...emptyAgentToolDraft(), name: server.name }
  const rows = (
    values: Record<string, string> | { key: string; configured: boolean }[] | undefined
  ): SecretDraft[] =>
    Array.isArray(values)
      ? values.map((row) => ({ ...row, id: createUuid(), value: '' }))
      : Object.entries(values ?? {}).map(([key, value]) => ({
          id: createUuid(),
          key,
          value,
          configured: false
        }))
  return 'url' in server
    ? { ...draft, url: server.url, headers: rows(server.headers) }
    : {
        ...draft,
        mode: 'command',
        command: server.command,
        args: server.args.map((value) => ({ id: createUuid(), value })),
        env: rows(server.env)
      }
}
export function agentToolDraftInput(draft: AgentToolDraft): AgentToolInput {
  const rows = (values: SecretDraft[]) =>
    values.map(({ key, value, configured }) =>
      configured && value === '' ? { key, keep: true as const } : { key, value }
    )
  return draft.mode === 'url'
    ? { name: draft.name, url: draft.url, transport: 'http', headers: rows(draft.headers) }
    : {
        name: draft.name,
        command: draft.command,
        args: draft.args.map((arg) => arg.value),
        env: rows(draft.env)
      }
}
/** Why the draft can't be saved, in the reader's words; null when it can. */
export function agentToolDraftError(
  draft: AgentToolDraft,
  platform: NodeJS.Platform,
  t: CopyTranslate,
  saved?: AgentToolDetails
): string | null {
  const validationError = agentToolInputError(agentToolDraftInput(draft), platform, t)
  if (validationError) {
    return validationError
  }
  const remote = draft.mode === 'url'
  const rows = remote ? draft.headers : draft.env
  if (saved && rows.some((row) => row.configured && !row.value)) {
    const previous = saved.server
    const unchanged = remote
      ? 'url' in previous && agentToolUrlOrigin(previous.url) === agentToolUrlOrigin(draft.url)
      : 'command' in previous && previous.command === draft.command
    if (!unchanged) {
      return agentFailureText(agentFailure('toolDestinationChanged'), t)
    }
  }
  return null
}
