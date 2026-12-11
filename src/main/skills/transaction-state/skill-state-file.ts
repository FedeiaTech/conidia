import { createHash, randomUUID } from 'node:crypto'
import { mkdir, open, rm } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { renameSkillPathWithWindowsRetry } from '../filesystem/skill-windows-rename-retry'

export function skillInstallStateKey(canonicalPath: string): string {
  const normalized = resolve(canonicalPath)
  return createHash('sha256')
    .update(process.platform === 'win32' ? normalized.toLowerCase() : normalized)
    .digest('hex')
}

export async function writeSkillStateFile(path: string, value: unknown): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = `${path}.${process.pid}.${randomUUID()}.tmp`
  const handle = await open(temporary, 'wx', 0o600)
  try {
    await handle.writeFile(`${JSON.stringify(value)}\n`, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  try {
    await renameSkillPathWithWindowsRetry(temporary, path)
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined)
  }
}
