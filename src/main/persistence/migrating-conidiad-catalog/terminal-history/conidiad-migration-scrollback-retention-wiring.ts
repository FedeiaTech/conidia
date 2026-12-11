import type { Store } from '../../loading-store/store'
import {
  listConidiadMigrationSourceCutovers,
  setConidiadMigrationJournalChangeListener
} from '../cutover-journals/conidiad-migration-cutover-journal'

export function installConidiadMigrationScrollbackRetention(
  userDataPath: string,
  store: Pick<Store, 'syncConidiadMigrationScrollbackRetention'>
): void {
  const sync = (path: string): void => {
    try {
      // Retain bytes until durable commit/abort; closed tabs must still upload on retry.
      const pending = listConidiadMigrationSourceCutovers(path).filter(
        (cutover) => cutover.phase === 'source-fenced' || cutover.phase === 'destination-staged'
      )
      store.syncConidiadMigrationScrollbackRetention(pending.map((cutover) => cutover.manifest))
    } catch (error) {
      // An unreadable journal keeps whatever is held; releasing on a guess could lose bytes.
      console.warn('[conidiad-migration] Could not sync scrollback retention:', error)
    }
  }
  setConidiadMigrationJournalChangeListener(sync)
  sync(userDataPath)
}
