import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { compareAppVersions } from '../../shared/app-lifecycle/identity/app-version'
import {
  LATEST_UPDATE_MANIFEST_URL,
  parseUpdateManifest,
  updateInstallerUrl,
  type UpdateInstallResult
} from '../../shared/updates/update-install'

export type UpdateInstallerDeps = {
  currentVersion: string
  platform: NodeJS.Platform
  tempDir: string
  fetch: (url: string) => Promise<Response>
  writeInstaller: (path: string, bytes: Uint8Array) => Promise<void>
  /** Starts the installer detached so it outlives this app, which it replaces. */
  launchInstaller: (path: string, args: string[]) => void
  quit: () => void
}

// Why: /S installs silently over this install; --updated keeps terminals alive and gives the
// quitting app its grace period; --force-run starts the new version when the install ends.
export const SILENT_UPDATE_ARGS = ['/S', '--updated', '--force-run']

let inFlight: Promise<UpdateInstallResult> | null = null

export function installLatestUpdate(deps: UpdateInstallerDeps): Promise<UpdateInstallResult> {
  // A second click while a download runs joins it instead of starting another installer.
  inFlight ??= runInstall(deps).finally(() => {
    inFlight = null
  })
  return inFlight
}

async function runInstall(deps: UpdateInstallerDeps): Promise<UpdateInstallResult> {
  if (deps.platform !== 'win32') {
    return { ok: false, error: 'Automatic updates are only available on Windows.' }
  }
  try {
    const manifestResponse = await deps.fetch(LATEST_UPDATE_MANIFEST_URL)
    if (!manifestResponse.ok) {
      return { ok: false, error: `Could not read the latest release (${manifestResponse.status}).` }
    }
    const manifest = parseUpdateManifest(await manifestResponse.text())
    if (!manifest) {
      return { ok: false, error: 'The latest release has no valid Windows installer.' }
    }
    if (compareAppVersions(manifest.version, deps.currentVersion) <= 0) {
      return { ok: true, status: 'up-to-date' }
    }
    const installerResponse = await deps.fetch(
      updateInstallerUrl(manifest.version, manifest.fileName)
    )
    if (!installerResponse.ok) {
      return { ok: false, error: `Could not download the update (${installerResponse.status}).` }
    }
    const bytes = new Uint8Array(await installerResponse.arrayBuffer())
    if (manifest.size !== null && bytes.byteLength !== manifest.size) {
      return { ok: false, error: 'The downloaded update is incomplete. Try again.' }
    }
    const digest = createHash('sha512').update(bytes).digest('base64')
    if (digest !== manifest.sha512) {
      return { ok: false, error: 'The downloaded update does not match the published one.' }
    }
    const installerPath = join(
      deps.tempDir,
      `conidia-update-${manifest.version}`,
      manifest.fileName
    )
    await deps.writeInstaller(installerPath, bytes)
    deps.launchInstaller(installerPath, SILENT_UPDATE_ARGS)
    deps.quit()
    return { ok: true, status: 'installing', version: manifest.version }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export async function writeInstallerFile(path: string, bytes: Uint8Array): Promise<void> {
  const folder = join(path, '..')
  await rm(folder, { recursive: true, force: true })
  await mkdir(folder, { recursive: true })
  await writeFile(path, bytes)
}

export function launchInstallerDetached(path: string, args: string[]): void {
  const child = spawn(path, args, { detached: true, stdio: 'ignore', windowsHide: false })
  child.unref()
}
