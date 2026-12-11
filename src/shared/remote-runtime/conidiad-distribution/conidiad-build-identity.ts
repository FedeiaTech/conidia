import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { CONIDIAD_LAUNCHER_FILENAME, CONIDIAD_SERVER_ENTRY_FILENAME } from './conidiad-artifacts'
import {
  CONIDIAD_STANDALONE_POSIX_EXECUTABLE,
  CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE
} from './conidiad-standalone-executable'

export const CONIDIAD_BUILD_HASH_LENGTH = 16

/** The launcher embeds its server digest, keeping the hash older clients calculate. */
export function hashConidiadLauncher(entryPath: string): string {
  const dir = dirname(entryPath)
  const candidates =
    basename(entryPath) === CONIDIAD_LAUNCHER_FILENAME
      ? [
          join(dir, CONIDIAD_STANDALONE_POSIX_EXECUTABLE),
          join(dir, CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE),
          entryPath
        ]
      : [entryPath]
  let entry: string | undefined
  let lastError: unknown
  for (const candidate of candidates) {
    try {
      entry = realpathSync(candidate)
      break
    } catch (error) {
      lastError = error
    }
  }
  if (entry === undefined) {
    throw lastError
  }
  const launcher =
    basename(entry) === CONIDIAD_SERVER_ENTRY_FILENAME
      ? join(dirname(entry), CONIDIAD_LAUNCHER_FILENAME)
      : entry
  return createHash('sha256')
    .update(readFileSync(launcher))
    .digest('hex')
    .slice(0, CONIDIAD_BUILD_HASH_LENGTH)
}
