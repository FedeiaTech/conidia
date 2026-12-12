export const TELEMETRY_INSTALL_ID_MAX_LENGTH = 64

export function isTelemetryInstallId(value: unknown): value is string {
  return (
    typeof value === 'string' && value.length > 0 && value.length <= TELEMETRY_INSTALL_ID_MAX_LENGTH
  )
}

export type TelemetrySettings = {
  /** New users: true at install. Existing users: null until they resolve the first-launch banner. */
  optedIn: boolean | null
  /** Anonymous UUID v4. Generated on first run. Stable across launches; not surfaced in the UI. */
  installId: string
  /** Cohort marker: true for pre-existing profiles (gates the opt-in banner), false for fresh installs. */
  existedBeforeTelemetryRelease: boolean
}
