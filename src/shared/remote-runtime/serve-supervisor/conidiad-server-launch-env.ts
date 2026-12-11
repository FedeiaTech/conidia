import { CONIDIAD_IDLE_TIMEOUT_ENV } from '../conidiad-lifecycle/conidiad-idle-exit'
import { CONIDIAD_MANAGED_ACTIVATION_ROOT_ENV } from './conidiad-managed-launch-env'

/** WSL-host launch marker; SSH guests and WSLg retain their original PATH. */
export const CONIDIAD_WSL_HOST_ENV = 'CONIDIA_WSL_CONIDIAD_HOST'

/** Desktop-provided registry ID; guests cannot read it themselves. */
export const CONIDIAD_WSL_DISTRO_GUID_ENV = 'CONIDIA_WSL_DISTRO_GUID'

/** The AppImage file `conidia serve` runs from: conidiad's slot has no Electron, so its browser helper launches this. */
export const CONIDIA_SERVE_APPIMAGE_ENV = 'CONIDIA_SERVE_APPIMAGE'

/** Set by local `conidia serve`: this server shares the desktop's profile, so it asks like the desktop. */
export const CONIDIA_SERVE_DESKTOP_PROFILE_ENV = 'CONIDIA_SERVE_DESKTOP_PROFILE'

/**
 * What a client puts in a server's launch env. A user's own `conidiad` started from one of the
 * server's shells is not that server, so every pane scrubs these.
 */
export const CONIDIAD_SERVER_LAUNCH_ENV_KEYS = [
  // Not client-managed.
  CONIDIAD_MANAGED_ACTIVATION_ROOT_ENV,
  // Keeps the default idle window.
  CONIDIAD_IDLE_TIMEOUT_ENV,
  // Not a WSL host: no migration capabilities, no /mnt/c refusal, no account-push wait.
  CONIDIAD_WSL_HOST_ENV,
  CONIDIAD_WSL_DISTRO_GUID_ENV,
  // A user's own conidiad must look up its own installed app.
  CONIDIA_SERVE_APPIMAGE_ENV,
  // A user's own conidiad has its own profile.
  CONIDIA_SERVE_DESKTOP_PROFILE_ENV
] as const
