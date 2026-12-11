/** Managed launches alone enable idle exit and name the activation fence that keeps updates/rollbacks alive.
 * Dependency-free so the conidiad launcher can read it. */
export const CONIDIAD_MANAGED_ACTIVATION_ROOT_ENV = 'CONIDIA_CONIDIAD_MANAGED_ACTIVATION_ROOT'

/** Host login env naming a machine's own managed-server data on a shared home; clones copy /etc/machine-id. */
export const CONIDIA_MACHINE_NAME_ENV = 'CONIDIA_MACHINE_NAME'
