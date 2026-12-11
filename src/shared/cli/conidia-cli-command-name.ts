import { getAppEnvironment, hasAppEnvironment } from '../app-lifecycle/app-environment'

export function getConidiaCliCommandNameForPlatform(platform: NodeJS.Platform): string {
  if (platform === 'linux') {
    return 'conidia-ide'
  }
  if (platform === 'win32') {
    return 'conidia.cmd'
  }
  return 'conidia'
}

/** The GNOME-conflict `conidia-ide` rename is desktop-only: SSH relays and headless Conidia servers put plain `conidia` on PATH. */
export function skipsLinuxConidiaCliRename(isRemote: boolean | undefined): boolean {
  if (isRemote) {
    return true
  }
  // Only a headless server publishes its own launcher; Windows ones (WSL launches) keep the rename.
  const launcher = hasAppEnvironment() ? getAppEnvironment().getCliLauncherPath?.() : null
  return launcher?.endsWith('/conidia') ?? false
}
