import { useCallback, useMemo } from 'react'
import type { ComposerAutocomplete } from '../../../../shared/native-chat/input/composer/native-chat-composer-autocomplete'
import { useNativeChatMentionFiles } from './composer/pickers/use-native-chat-mention-files'
import type { NativeChatMentionToken } from './composer/editor/native-chat-composer-input'

/** `@` names workspace files, in the file menu's shape so keys are shared. */
export function useNativeChatComposerMentions(
  picker: {
    autocomplete: ComposerAutocomplete
    completeMention: (path: string, token?: NativeChatMentionToken, from?: number) => void
  },
  files: {
    terminalTabId: string
    structuredWorktreeId: string | undefined
    caret?: number
  }
) {
  const { completeMention } = picker
  const query = picker.autocomplete.mode === 'mention' ? (picker.autocomplete.query ?? null) : null
  // A query with a space never names a file.
  const fileQuery = query !== null && /\s/.test(query) ? null : query
  const mentionFiles = useNativeChatMentionFiles({
    terminalTabId: files.terminalTabId,
    structuredWorktreeId: files.structuredWorktreeId,
    query: fileQuery
  })
  const chooseMention = useCallback((value: string) => completeMention(value), [completeMention])
  return useMemo(() => ({ mentionFiles, chooseMention }), [mentionFiles, chooseMention])
}
