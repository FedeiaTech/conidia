import { conidiaSessionAddressSql } from '../conidia-session-address-sql'
import type { ConidiaSessionId } from '../../../../../shared/agent-session/identity/conidia-session-address'
import type { RunRow } from '../orchestration-records'

type RunCoordinatorConidiaSessionFields = Pick<
  RunRow,
  'coordinator_conidia_session_id' | 'coordinator_conidia_session_id_generation' | 'consumer_generation'
>

/** Count a coordinator session id only at its stamped consumer generation; older writers bump generation without clearing it. */
export function currentRunCoordinatorConidiaSessionId(
  run: RunCoordinatorConidiaSessionFields
): ConidiaSessionId | null {
  return run.coordinator_conidia_session_id_generation === run.consumer_generation
    ? run.coordinator_conidia_session_id
    : null
}

/** The same rule in SQL, for a `runs` row named `row` (a table name, alias, or `NEW`). */
export function currentRunCoordinatorConidiaSessionIdSql(row: string): string {
  return `(CASE WHEN ${row}.coordinator_conidia_session_id_generation = ${row}.consumer_generation
    THEN ${row}.coordinator_conidia_session_id END)`
}

/** The coordinator's `conidia_session_id:<id>` address in SQL; NULL when it has no current Conidia session id. */
export function currentRunCoordinatorSessionAddressSql(row: string): string {
  return conidiaSessionAddressSql(currentRunCoordinatorConidiaSessionIdSql(row))
}
