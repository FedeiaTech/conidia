import { CONIDIA_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/conidia-session-address-prefix'

/** Format bare ids as session addresses (NULL stays NULL); never strip addresses and risk matching handles or Runs. */
export function conidiaSessionAddressSql(conidiaSessionIdSql: string): string {
  return `('${CONIDIA_SESSION_ADDRESS_PREFIX}' || ${conidiaSessionIdSql})`
}

/** The bare id a session address names, NULL for anything else; comparing ids lets the id index serve. */
export function conidiaSessionIdOfAddressSql(addressSql: string): string {
  return `(CASE WHEN substr(${addressSql}, 1, ${CONIDIA_SESSION_ADDRESS_PREFIX.length}) = '${CONIDIA_SESSION_ADDRESS_PREFIX}'
    THEN substr(${addressSql}, ${CONIDIA_SESSION_ADDRESS_PREFIX.length + 1}) END)`
}
