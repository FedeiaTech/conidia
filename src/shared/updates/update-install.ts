import { parse } from 'yaml'
import { isValidAppVersion } from '../app-lifecycle/identity/app-version'

/** electron-builder writes this manifest next to the installer; every release uploads both. */
export const LATEST_UPDATE_MANIFEST_URL =
  'https://github.com/FedeiaTech/conidia/releases/latest/download/latest.yml'

export function updateInstallerUrl(version: string, fileName: string): string {
  return `https://github.com/FedeiaTech/conidia/releases/download/v${version}/${encodeURIComponent(fileName)}`
}

export type UpdateManifest = {
  version: string
  fileName: string
  /** Base64 SHA-512 of the installer, as electron-builder writes it. */
  sha512: string
  size: number | null
}

export type UpdateInstallResult =
  | { ok: true; status: 'installing'; version: string }
  | { ok: true; status: 'up-to-date' }
  | { ok: false; error: string }

export const UPDATES_IPC_CHANNELS = ['updates:install'] as const

export type UpdatesApi = {
  install: () => Promise<UpdateInstallResult>
}

// Why: the file name is joined into a download URL and a local path, so it must be one plain
// installer name: no folders, no parent references.
const SAFE_INSTALLER_NAME = /^[A-Za-z0-9._-]+\.exe$/

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseUpdateManifest(text: string): UpdateManifest | null {
  let data: unknown
  try {
    data = parse(text)
  } catch {
    return null
  }
  if (!isRecord(data)) {
    return null
  }
  const version = typeof data.version === 'string' ? data.version.trim() : ''
  const fileName = typeof data.path === 'string' ? data.path.trim() : ''
  const sha512 = typeof data.sha512 === 'string' ? data.sha512.trim() : ''
  if (!isValidAppVersion(version) || !SAFE_INSTALLER_NAME.test(fileName) || !sha512) {
    return null
  }
  const files = Array.isArray(data.files) ? data.files : []
  const entry = files.find((file): file is Record<string, unknown> => {
    return isRecord(file) && file.url === fileName
  })
  const size = entry && typeof entry.size === 'number' && entry.size > 0 ? entry.size : null
  return { version, fileName, sha512, size }
}
