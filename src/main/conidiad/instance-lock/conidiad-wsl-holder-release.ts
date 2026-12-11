/**
 * Lets a WSL distro stop once its conidiad idle-stops with nothing left to keep (R40). The desktop's
 * holder keeps the distro up; it reads this request and ends after conidiad's pid exits.
 */
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { CONIDIAD_WSL_HOLDER_RELEASE_FILENAME } from '../../../shared/remote-runtime/conidiad-lifecycle/conidiad-idle-exit'
import { writeSecureFile } from '../../../shared/secure-storage/secure-file'
import { CONIDIAD_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/conidiad-server-launch-env'
import type { ConidiadDaemonRetirement } from '../daemon/conidiad-daemon-retirement'

export function conidiadWslHolderReleasePath(userDataPath: string): string {
  return join(userDataPath, CONIDIAD_WSL_HOLDER_RELEASE_FILENAME)
}

/**
 * Only a WSL-host launch has a holder, and only a daemon that proved itself empty and left shows
 * no terminal would die with the distro. Why the launch marker: a setsid'd conidiad may lack WSL_DISTRO_NAME.
 */
export function idleStopMayReleaseWslHolder(
  env: NodeJS.ProcessEnv,
  daemon: ConidiadDaemonRetirement
): boolean {
  return env[CONIDIAD_WSL_HOST_ENV] === '1' && daemon.retirement === 'retired'
}

export function requestConidiadWslHolderRelease(userDataPath: string, pid = process.pid): void {
  writeSecureFile(conidiadWslHolderReleasePath(userDataPath), `${pid}\n`)
}

/**
 * A starting conidiad may be given work, so any earlier request no longer stands. WSL-host launches
 * only; never throws, so a locked or unwritable data root cannot fail a start or a stop.
 */
export function withdrawConidiadWslHolderRelease(
  userDataPath: string,
  env: NodeJS.ProcessEnv = process.env
): void {
  if (env[CONIDIAD_WSL_HOST_ENV] !== '1') {
    return
  }
  try {
    rmSync(conidiadWslHolderReleasePath(userDataPath), { force: true })
  } catch (error) {
    console.error('[conidiad] could not withdraw the WSL holder release request:', error)
  }
}
