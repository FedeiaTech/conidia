import type { OrchestrationDb } from '../orchestration-db'

/** What a Dispatch was started for and Dispatches indexed by their creator. Each part is skipped when already present. */
export function migrateV48(this: OrchestrationDb, current: number): void {
  if (current >= 48) {
    return
  }
  if (!this.hasColumn('dispatch_contexts', 'origin_ref')) {
    this.db.exec('ALTER TABLE dispatch_contexts ADD COLUMN origin_ref TEXT')
  }
  this.db.exec(`
    CREATE INDEX IF NOT EXISTS idx_dispatch_contexts_origin
      ON dispatch_contexts(origin_ref) WHERE origin_ref IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_dispatch_creator_conidia_session_id
      ON dispatch_contexts(creator_conidia_session_id) WHERE creator_conidia_session_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_dispatch_creator_pane_key
      ON dispatch_contexts(creator_pane_key) WHERE creator_pane_key IS NOT NULL;
  `)
}
