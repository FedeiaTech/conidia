import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { CONIDIAD_CLI_PACKAGE_FILENAME } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import {
  setAppEnvironment,
  type AppEnvironment
} from '../../../shared/app-lifecycle/app-environment'
import { createNodeServiceEnvironment } from '../../backend/node-service-environment'
import { setSecretStore } from '../../../shared/secure-storage/secret-store'
import { resolveConidiadInstallRoot, resolveConidiadPath } from './conidiad-app-paths'
import { getConidiadCliLauncherPath } from '../serve-startup/conidiad-cli-launcher'
import { createConidiadSecretStore, type ConidiadSecretStore } from '../credentials/conidiad-secret-store'
import { setSpeechServiceFactories } from '../../speech/speech-runtime-service'
import { conidiadSpeechServiceFactories } from './conidiad-speech-services'

let quitRegisteredHandlers = (): void => {}

export function runConidiadQuitHandlers(): void {
  quitRegisteredHandlers()
}

function createNodeAppEnvironment(): AppEnvironment {
  const host = createNodeServiceEnvironment({
    getPath: resolveConidiadPath,
    getAppPath: () => resolveConidiadInstallRoot(),
    getVersion: () => process.env.CONIDIA_VERSION ?? '0.0.0-conidiad',
    isPackaged: () => true,
    getCliLauncherPath: getConidiadCliLauncherPath
  })
  quitRegisteredHandlers = host.runQuitHandlers
  return host.environment
}

let conidiadSecretStore: ConidiadSecretStore | null = null

export async function prepareConidiadSecretStore(
  keyDir: string,
  userDataPath: string
): Promise<boolean> {
  if (!conidiadSecretStore) {
    throw new Error('conidiad_secret_store_not_installed — call installConidiadHostAdapters() first')
  }
  return conidiadSecretStore.prepare({ keyDir, userDataPath })
}

/** Stamp the bundle’s own release so inherited desktop versions cannot misidentify this server. */
export function stampConidiadAppVersion(installRoot: () => string = resolveConidiadInstallRoot): void {
  let version: unknown
  try {
    const path = join(installRoot(), ...CONIDIAD_CLI_PACKAGE_FILENAME.split('/'))
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    version = parsed && typeof parsed === 'object' && 'version' in parsed ? parsed.version : null
  } catch {
    return
  }
  if (typeof version === 'string' && version.length > 0) {
    process.env.CONIDIA_APP_VERSION = version
  }
}

export function installConidiadHostAdapters(): void {
  stampConidiadAppVersion()
  setAppEnvironment(createNodeAppEnvironment())
  conidiadSecretStore = createConidiadSecretStore()
  setSecretStore(conidiadSecretStore)
  setSpeechServiceFactories(conidiadSpeechServiceFactories)
}
