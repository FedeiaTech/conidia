import { translate } from '@/i18n/i18n'
import {
  NATIVE_CHAT_CONIDIA_STOP_COPY as COPY,
  type NativeChatConidiaStopCopyId,
  type NativeChatConidiaStopSay
} from '../../../../../../shared/native-chat/transcript/continuation/native-chat-conidia-stop-words'

const PIECES: Record<NativeChatConidiaStopCopyId, (machine: string | undefined) => string> = {
  update: (machine) =>
    translate('components.native-chat.notices.conidiaStopUpdate', COPY.update, { machine }),
  quit: (machine) =>
    translate('components.native-chat.notices.conidiaStopQuit', COPY.quit, { machine }),
  crash: (machine) =>
    translate('components.native-chat.notices.conidiaStopCrash', COPY.crash, { machine }),
  reboot: (machine) =>
    translate('components.native-chat.notices.conidiaStopReboot', COPY.reboot, { machine }),
  rebootUnnamed: () =>
    translate('components.native-chat.notices.conidiaStopRebootUnnamed', COPY.rebootUnnamed),
  remote: (machine) =>
    translate('components.native-chat.notices.conidiaStopRemote', COPY.remote, { machine }),
  canContinue: () =>
    translate('components.native-chat.notices.conidiaStopCanContinue', COPY.canContinue),
  unnamedServer: () =>
    translate('components.native-chat.notices.conidiaStopUnnamedServer', COPY.unnamedServer)
}

export const sayNativeChatConidiaStopTranslated: NativeChatConidiaStopSay = (id, machine) =>
  PIECES[id](machine)
