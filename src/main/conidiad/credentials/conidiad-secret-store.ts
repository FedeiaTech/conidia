// Always report available to prevent plaintext fallback; throw on seal/unseal when the key is unavailable.
import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { sweepStaleRecordStaging } from './conidiad-secret-key-record'
import {
  conidiadSecretStatePath,
  resolveState,
  type ConidiadSecretStorePrepareOptions,
  type StoreState
} from './conidiad-secret-key-resolution'
import { openConidiadSecret, sealConidiadSecret } from './conidiad-secret-sealing'
import { describeConidiadHostKeyGap } from './conidiad-secret-protection-gap'

export type ConidiadSecretStore = SecretStore & {
  prepare(options: ConidiadSecretStorePrepareOptions): Promise<boolean>
}

export function createConidiadSecretStore(
  log: (message: string) => void = (message) => console.warn(message)
): ConidiadSecretStore {
  let state: StoreState = { kind: 'pending' }
  const readyKey = (): Buffer => {
    if (state.kind === 'ready') {
      return state.key
    }
    throw new Error(
      state.kind === 'unavailable'
        ? state.message
        : 'conidiad_secret_store_not_prepared — the headless secret store has not loaded its key yet'
    )
  }
  return {
    isEncryptionAvailable: () => state.kind !== 'plaintext',
    encryptString: (plainText) => sealConidiadSecret(readyKey(), plainText),
    decryptString: (cipher) => openConidiadSecret(readyKey(), cipher),
    describeProtectionGap: () => {
      switch (state.kind) {
        case 'ready':
          return state.gap
        case 'unavailable':
          return state.message
        case 'plaintext':
          return state.reason
        case 'pending':
          return "Conidia's headless server has not loaded its credential key yet."
      }
    },
    describeSealing: () => {
      switch (state.kind) {
        case 'ready':
          return { kind: 'host-key', warning: state.gap ?? describeConidiadHostKeyGap(false) }
        case 'unavailable':
          return { kind: 'none', reason: state.message }
        case 'plaintext':
          return { kind: 'none', reason: state.reason }
        case 'pending':
          return {
            kind: 'none',
            reason: "Conidia's headless server has not loaded its credential key yet."
          }
      }
    },
    async prepare(next) {
      sweepStaleRecordStaging(conidiadSecretStatePath(next))
      state = await resolveState(next, log)
      return state.kind === 'ready'
    }
  }
}
