// One English table for agent tool failures people see: main keeps the English for the CLI and older
// clients and sends the code with it, and each client translates by code.
import type { CopyTranslate as AgentChatTranslate } from '../i18n/english-translate'

export const AGENT_FAILURE_COPY = {
  toolGone: 'This agent no longer has that tool.',
  toolDetailsInvalid: 'Tool details are invalid. Check the name, URL or executable and values.',
  toolDestinationChanged:
    'The credential destination changed. Re-enter saved values or remove their rows.',
  toolSavedValueGone: 'That saved value is no longer available. Re-enter it or remove its row.',
  toolValueMissing: 'Enter a value for each row, or remove the row.',
  toolCredentialsUnreadable:
    'The agent’s saved tool credentials are unreadable. Re-enter the tool’s values.',
  toolSignInManaged: 'Conidia signs in to this tool. Sign it in or out instead.',
  toolCredentialsRaced: 'The agent’s tool credentials changed in another Conidia. Try again.',
  toolSourceManaged: 'Conidia manages this tool. Change it where you set it up.',
  toolValuesUnmoved: 'A tool still holds its saved values. Reopen the agent’s tools to move them.',
  toolCodexCheckFailed:
    'Codex could not check or connect the tools. Check its setup and try again.',
  toolCodexNoThread: 'Codex started no thread to check the tools in.',
  toolSignInFolderFailed: "Couldn't prepare the sign-in folder: {{detail}}",
  toolClaudePrepareFailed:
    "Couldn't prepare {{name}} in Claude Code. Check its tool configuration.",
  toolNameTaken: 'This agent already has a tool named {{name}}.',
  toolNameTakenByAgent:
    'Your {{agent}} already has a tool named {{name}}, which this agent gets too. Pick another name with --name.',
  toolNameTakenByCodexStdio:
    "Your Codex already has a local tool named {{name}}, so this agent's {{name}} can't run. Rename this agent's tool.",
  toolNotUpdated: 'The tool was not updated.',
  toolSignInAddressIncomplete: 'Paste the whole address the sign-in page ended on.',
  toolSignInAddressWrong:
    "That isn't the address this sign-in ends on. Start it again with Connect, sign in, then paste the address your browser shows.",
  toolSignInEnded: 'The sign-in had already ended or timed out. Start it again with Connect.',
  toolNotFound: 'This agent has no tool named {{name}}.',
  toolNeedsNoSignIn: '{{name}} uses its saved values and needs no sign-in.',
  toolSignInAgentUnsupported:
    'Conidia signs {{name}} in only for Claude Code and Codex. Add it with its sign-in values instead.',
  toolCodexNoSignInPage: 'Codex gave no sign-in page for {{name}}.',
  toolClaudeSignInFailed: "Claude couldn't start signing in to {{name}}.",
  toolClaudeNoSignInPage: "Claude didn't open a sign-in page for {{name}}."
} as const

export type AgentFailureCode = keyof typeof AGENT_FAILURE_COPY

export type AgentFailureParams = Record<string, string | number>

/** A failure by code, as main sends it next to its English. */
export type AgentFailure = { code: AgentFailureCode; params?: AgentFailureParams }

const SLOT = /\{\{(\w+)\}\}/g

export function isAgentFailureCode(value: unknown): value is AgentFailureCode {
  return typeof value === 'string' && Object.hasOwn(AGENT_FAILURE_COPY, value)
}

export const AGENT_FAILURE_CODES: AgentFailureCode[] =
  Object.keys(AGENT_FAILURE_COPY).filter(isAgentFailureCode)

/** The English main shows and the CLI prints; one pass, so a value holding "{{x}}" stays verbatim. */
export function agentFailureEnglish(failure: AgentFailure): string {
  const params = failure.params ?? {}
  return AGENT_FAILURE_COPY[failure.code].replace(SLOT, (slot, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : slot
  )
}

export function agentFailure(code: AgentFailureCode, params?: AgentFailureParams): AgentFailure {
  return params && Object.keys(params).length > 0 ? { code, params } : { code }
}

/** The English of each failure in `table`, for main code that passes failures as text. */
export function agentFailureEnglishTable<K extends string>(
  table: Record<K, AgentFailure>
): Record<K, string> {
  const english: Partial<Record<K, string>> = {}
  for (const name in table) {
    english[name] = agentFailureEnglish(table[name])
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the loop filled every key of `table`.
  return english as Record<K, string>
}

/** Thrown in main; RPC sends its English as the message and its code in `data.agentFailure`. */
export class AgentFailureError extends Error {
  readonly data: { agentFailure: AgentFailure }

  constructor(code: AgentFailureCode, params?: AgentFailureParams) {
    const failure = agentFailure(code, params)
    super(agentFailureEnglish(failure))
    this.name = 'AgentFailureError'
    this.data = { agentFailure: failure }
  }
}

/** A failure from the wire, or null when its code is unknown here or a slot's value is missing. */
export function readAgentFailure(value: unknown): AgentFailure | null {
  if (typeof value !== 'object' || value === null) {
    return null
  }
  const code: unknown = 'code' in value ? value.code : undefined
  const params: unknown = 'params' in value ? value.params : undefined
  if (!isAgentFailureCode(code)) {
    return null
  }
  const values: AgentFailureParams = {}
  if (typeof params === 'object' && params !== null) {
    for (const [name, entry] of Object.entries(params)) {
      if (typeof entry === 'string' || (typeof entry === 'number' && Number.isFinite(entry))) {
        values[name] = entry
      }
    }
  }
  const template = AGENT_FAILURE_COPY[code]
  const filled = [...template.matchAll(SLOT)].every(([, name]) => Object.hasOwn(values, name))
  return filled ? agentFailure(code, values) : null
}

/** A failure in the reader's language; English is the catalog's fallback. */
export function agentFailureText(failure: AgentFailure, t: AgentChatTranslate): string {
  return t(`agentTools.failures.${failure.code}`, AGENT_FAILURE_COPY[failure.code], failure.params)
}

/** A status line main sent as English with an optional code: translated when the code is known. */
export function agentCodedText(english: string, failure: unknown, t: AgentChatTranslate): string {
  const known = readAgentFailure(failure)
  return known ? agentFailureText(known, t) : english
}
