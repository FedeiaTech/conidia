import { app } from 'electron'
import { join } from 'node:path'

let conidiaProfileDirectory: string | null = null

/** Browser profile ids repeat across Conidia profiles ("default"), so their extension data lives per Conidia profile. */
export function configureBrowserExtensionProfileDataDirectory(profileDirectory: string): void {
  conidiaProfileDirectory = profileDirectory
}

/** Root of the per-browser-profile extension stores (sync storage, grants and state, DNR). */
export function getBrowserExtensionProfileDataDirectory(): string {
  return join(conidiaProfileDirectory ?? app.getPath('userData'), 'browser-extensions')
}
