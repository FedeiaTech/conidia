import {
  CONIDIA_APP_RESTART_ABORTED_EVENT,
  CONIDIA_APP_RESTART_STARTED_EVENT
} from '../../../../shared/app-lifecycle/shutdown/app-restart-events'
import { CONIDIA_RENDERER_SHUTDOWN_CHECKPOINT_ABORTED_EVENT } from '../../../../shared/app-lifecycle/shutdown/renderer-shutdown-events'

let intentionalAppRestartInProgress = false

export function isIntentionalAppRestartInProgress(): boolean {
  return intentionalAppRestartInProgress
}

export function registerAppRestartBypass(): () => void {
  const markInProgress = (): void => {
    intentionalAppRestartInProgress = true
  }
  const clearInProgress = (): void => {
    intentionalAppRestartInProgress = false
  }

  window.addEventListener(CONIDIA_APP_RESTART_STARTED_EVENT, markInProgress)
  window.addEventListener(CONIDIA_APP_RESTART_ABORTED_EVENT, clearInProgress)
  window.addEventListener(CONIDIA_RENDERER_SHUTDOWN_CHECKPOINT_ABORTED_EVENT, clearInProgress)

  return () => {
    window.removeEventListener(CONIDIA_APP_RESTART_STARTED_EVENT, markInProgress)
    window.removeEventListener(CONIDIA_APP_RESTART_ABORTED_EVENT, clearInProgress)
    window.removeEventListener(CONIDIA_RENDERER_SHUTDOWN_CHECKPOINT_ABORTED_EVENT, clearInProgress)
    // HMR can re-register listeners; cleanup must reset the flag so failed restarts cannot suppress later unsaved-change prompts.
    intentionalAppRestartInProgress = false
  }
}
