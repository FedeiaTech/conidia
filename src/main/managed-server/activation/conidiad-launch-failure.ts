import { ConidiadWindowsLaunchFailedError } from '../install/conidiad-remote-launch-windows'
import { ConidiadLaunchReadinessError } from './conidiad-active-readiness'

/** A launch that ended a run: it never became ready, or the host reported it could not start. */
export function isConidiadLaunchFailure(error: unknown): error is Error {
  return (
    error instanceof ConidiadLaunchReadinessError || error instanceof ConidiadWindowsLaunchFailedError
  )
}

/** Only a readiness failure had a running conidiad, whose death the next conidiad will report. */
export function conidiadLaunchFailureRanProcess(error: Error): boolean {
  return error instanceof ConidiadLaunchReadinessError
}
