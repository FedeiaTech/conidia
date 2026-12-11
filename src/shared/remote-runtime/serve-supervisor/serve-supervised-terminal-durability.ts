/** Set by `conidia serve` on its conidiad child: '1' when a service manager supervises it, '' otherwise. */
export const CONIDIA_SERVE_SUPERVISED_ENV = 'CONIDIA_SERVE_SUPERVISED'

/** EX_TEMPFAIL: a supervised conidiad had no terminal daemon, so its terminals would die on restart. */
export const CONIDIAD_EXIT_TERMINALS_NOT_DURABLE = 75
