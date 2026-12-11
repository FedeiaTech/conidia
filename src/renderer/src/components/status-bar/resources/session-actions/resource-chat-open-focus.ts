import { requestNativeChatComposerFocus } from '@/components/native-chat/composer/focus/native-chat-composer-focus-intent'
import { useAppStore } from '../../../../store/index'
import { selectFrontTab } from '../../../../store/slices/tabs/active-tab-selection'
import { focusResourceManagerTrigger } from '../popover/resource-usage-status-trigger'

/**
 * Where focus goes once a chat row's open settles, if nothing took it. Reselecting an already-shown
 * chat moves no focus, so its composer takes it; any other tab in front means the open
 * failed, so the trigger takes focus back.
 */
export function settleChatOpenFocus(agentSessionId: string): void {
  if (document.activeElement && document.activeElement !== document.body) {
    return
  }
  const tab = selectFrontTab(useAppStore.getState())
  const opened = tab?.contentType === 'agent-session' && tab.entityId === agentSessionId
  if (tab && opened) {
    requestNativeChatComposerFocus(tab.id)
  } else {
    focusResourceManagerTrigger()
  }
}
