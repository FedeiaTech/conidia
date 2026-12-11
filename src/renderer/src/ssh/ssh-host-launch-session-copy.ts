/** The macOS Local Network warning for a server whose launching SSH session ended. */
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { SshHostServerStatusLine } from './ssh-host-server-status-copy'

export function launchSessionEndedLine(t: Translate = translate): SshHostServerStatusLine {
  return {
    tone: 'warning',
    text: t(
      'auto.components.settings.sshHostServer.launchSessionEnded',
      'Terminals on this Mac may have lost local network access because the SSH session that started this host’s Conidia server ended. Restart Conidia’s server to restore it.'
    )
  }
}
