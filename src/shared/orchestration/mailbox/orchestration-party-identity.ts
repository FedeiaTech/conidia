import type { ConidiaSessionId } from '../../agent-session/identity/conidia-session-address'

/** PTY parties use terminal handle/pane, structured parties use Conidia session identity (conidia_session_id:<id>).
 * Structured workers also have handles/panes; ordinary chats do not. Build identity at lookup boundaries and pass it whole. */
export type OrchestrationPartyIdentity = Readonly<{
  /** Mailbox address the party sends from and reads: its terminal handle, else its session address. */
  address: string
  terminalHandle: string | null
  paneKey: string | null
  /** The bare Conidia session id the party is addressed by; mail spells it `conidia_session_id:<id>`. */
  conidiaSessionId: ConidiaSessionId | null
}>
