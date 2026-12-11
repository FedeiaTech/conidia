import process from 'node:process'
import { startBackendCore } from '../../backend/core-runtime'
import { resolveUserDataPath } from './conidiad-app-paths'
import { prepareConidiadCliLauncher } from '../serve-startup/conidiad-cli-launcher'
import { installConidiadHostAdapters, runConidiadQuitHandlers } from './conidiad-host-adapters'
import { prepareConidiadSecretStoreAndMigrate } from '../credentials/conidiad-secret-store-startup'
import type { ConidiadHandle, ConidiadOptions } from '../serve-startup/conidiad-start-contract'
import { stampRuntimeSourceEnv } from '../../../shared/remote-runtime/host-catalog/runtime-source-env'
import { CONIDIA_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'

/** Resolve after transport readiness publishes the desktop-compatible serve payload. */
export async function startConidiad(options: ConidiadOptions = {}): Promise<ConidiadHandle> {
  installConidiadHostAdapters()
  // Inherited terminal identity must not fence conidiad’s CLI children to the launching desktop.
  stampRuntimeSourceEnv(process.env, null)
  const userDataPath = resolveUserDataPath()
  // Override inherited data roots so CLI-shared Codex homes resolve on this host.
  process.env.CONIDIA_USER_DATA_PATH = userDataPath
  return startBackendCore({
    userDataPath,
    supervised: process.env[CONIDIA_SERVE_SUPERVISED_ENV] === '1',
    options,
    prepareCliLauncher: prepareConidiadCliLauncher,
    prepareSecrets: prepareConidiadSecretStoreAndMigrate,
    runQuitHandlers: runConidiadQuitHandlers
  })
}
