import { readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readNodeFileWithinLimit } from '../../../shared/file-content/node-bounded-file-reader'
import {
  acquireSkillInstallLock,
  reclaimDeadSkillInstallLocks,
  skillInstallLockPath
} from './skill-install-lock'
import { skillInstallStateKey } from './skill-state-file'
import { WslSkillInstallFilesystem } from '../filesystem/skill-wsl-install-filesystem'
import {
  readSkillDeleteRecoveryJournal,
  recoverSkillDeleteTransaction
} from '../skill-delete/skill-delete-recovery'

const MAX_PENDING_TRANSACTION_JOURNALS = 64
const MAX_TRANSACTION_JOURNAL_BYTES = 4 * 1024 * 1024

type PendingDelete = { canonicalPath: string; journalKey: string }

export type SkillTransactionStartupRecoveryReport = {
  scanned: number
  recovered: number
  orphanedLocksReclaimed: number
  failures: { journalKey: string; code: string }[]
  truncated: boolean
}

function failureCode(error: unknown): string {
  return error instanceof Error && /^skill-[a-z0-9-]+$/.test(error.message)
    ? error.message
    : 'skill-transaction-startup-recovery-failed'
}

async function readPendingDelete(path: string, journalKey: string): Promise<PendingDelete> {
  const parsed: unknown = JSON.parse(
    (await readNodeFileWithinLimit(path, MAX_TRANSACTION_JOURNAL_BYTES)).buffer.toString('utf8')
  )
  const canonicalPath =
    parsed && typeof parsed === 'object' && 'canonicalPath' in parsed
      ? (parsed as { canonicalPath?: unknown }).canonicalPath
      : null
  if (
    typeof canonicalPath !== 'string' ||
    canonicalPath.length > 32_768 ||
    skillInstallStateKey(canonicalPath) !== journalKey
  ) {
    throw new Error('skill-transaction-journal-invalid')
  }
  return { canonicalPath, journalKey }
}

async function listDeleteJournals(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }
    throw error
  })
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right))
}

async function replayDelete(stateDirectory: string, { canonicalPath }: PendingDelete) {
  const journal = await readSkillDeleteRecoveryJournal(stateDirectory, canonicalPath)
  if (!journal) {
    return false
  }
  if (journal.wslDistro && process.platform !== 'win32') {
    throw new Error('skill-transaction-wsl-recovery-unavailable')
  }
  const filesystem = journal.wslDistro
    ? new WslSkillInstallFilesystem(journal.wslDistro, [dirname(canonicalPath)])
    : undefined
  // Authorize replay from journal roots before touching disk; they are its sole containment evidence.
  filesystem?.authorizeRoots(journal.allowedRoots)
  await recoverSkillDeleteTransaction(stateDirectory, canonicalPath, filesystem)
  return true
}

export async function recoverPendingSkillTransactions(
  stateDirectory: string
): Promise<SkillTransactionStartupRecoveryReport> {
  const directory = join(stateDirectory, 'delete-journals')
  const [names, locks] = await Promise.all([
    listDeleteJournals(directory),
    reclaimDeadSkillInstallLocks(stateDirectory)
  ])
  const report: SkillTransactionStartupRecoveryReport = {
    scanned: 0,
    recovered: 0,
    orphanedLocksReclaimed: locks.reclaimed,
    failures: [],
    truncated: names.length > MAX_PENDING_TRANSACTION_JOURNALS || locks.truncated
  }
  for (const name of names.slice(0, MAX_PENDING_TRANSACTION_JOURNALS)) {
    const journalKey = name.slice(0, -'.json'.length)
    const fail = (error: unknown) => report.failures.push({ journalKey, code: failureCode(error) })
    let releaseLock: (() => Promise<void>) | null = null
    try {
      const pending = await readPendingDelete(join(directory, name), journalKey)
      report.scanned += 1
      releaseLock = await acquireSkillInstallLock({
        path: skillInstallLockPath(stateDirectory, pending.canonicalPath)
      })
      if (await replayDelete(stateDirectory, pending)) {
        report.recovered += 1
      }
    } catch (error) {
      fail(error)
    } finally {
      await releaseLock?.().catch(fail)
    }
  }
  return report
}
