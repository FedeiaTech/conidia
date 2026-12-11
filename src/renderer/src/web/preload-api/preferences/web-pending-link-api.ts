import { noopUnsubscribe } from '../web-storage'

/** The web client has no OS shell delivering conidia:// links, so none is ever pending. */
export const WEB_PENDING_LINK_API = {
  onBotLinkPending: () => noopUnsubscribe,
  consumePendingBotLink: () => Promise.resolve(null),
  onOpenPluginInstallLink: () => noopUnsubscribe,
  consumePendingPluginInstallLink: () => Promise.resolve(null)
}
