import { overlayEnvironmentVariables } from '../../shell/launch/environment-overlay'

export const CLAUDE_ENTRYPOINT_ENV = 'CLAUDE_CODE_ENTRYPOINT'
const CONIDIA_CLAUDE_CHAT_ENTRYPOINT = 'conidia'

/** Only structured chats own this identity; other Claude processes retain their CLI default. */
export function withConidiaClaudeChatEntrypoint(
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform
): Record<string, string> {
  return overlayEnvironmentVariables(
    env,
    { [CLAUDE_ENTRYPOINT_ENV]: CONIDIA_CLAUDE_CHAT_ENTRYPOINT },
    platform
  )
}
