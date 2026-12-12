import { useEffect } from 'react'
import { showReleaseCheckNotice } from './release-check-notice'

/** Shows the result of release checks pushed by the main process. Renders nothing itself. */
export function ReleaseCheckNotices(): null {
  useEffect(() => window.api.ui.onReleaseCheck(showReleaseCheckNotice), [])
  return null
}
