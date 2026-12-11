import { hasModernAutomationLaunchSetup } from '../../../../shared/automations/launch/automation-launch-setup'
import { automationCanonicalLaunchSetup } from '../../../../shared/automations/launch/automation-canonical-launch-setup'
import { AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY } from '../../../../shared/automations/automation-runtime-capabilities'
import {
  parseConidiadMigrationCatalogAbortResult,
  parseConidiadMigrationCatalogState
} from '../../../../shared/conidiad-migration/conidiad-migration-catalog-state'

import type {
  ConidiadMigrationCatalogAbortResult,
  ConidiadMigrationCatalogState,
  ConidiadMigrationManifest
} from '../../../../shared/conidiad-migration/conidiad-migration-manifest'

import {
  findUnsupportedMigrationBlobKind,
  conidiadMigrationBlobKindUnsupportedBlocker
} from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'

import type { ConidiadMigrationBlobDescriptor } from '../../../../shared/conidiad-migration/conidiad-migration-blob-transfer'
import { conidiadMigrationManifestBlobs } from '../../../../shared/conidiad-migration/conidiad-migration-automation-run-history'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import { assertConidiadMigrationRequestFits } from './conidiad-migration-request-budget'
import { hasExtraAgentArgs } from '../../../../shared/agent-launch/startup/automation-extra-agent-args'
import { requiredConidiadMigrationSourceCapability } from '../../../../shared/conidiad-migration/conidiad-migration-source-kind'
import type { CatalogRequestOptions } from './conidiad-migration-request'
import { sendSupportedMigrationRequest } from './conidiad-migration-request'

type ConidiadCatalogMigrationOperation = 'abort' | 'commit' | 'stage' | 'state'

const METHOD_BY_OPERATION: Record<ConidiadCatalogMigrationOperation, string> = {
  abort: 'conidiad.migration.abortCatalog',
  commit: 'conidiad.migration.commitCatalog',
  stage: 'conidiad.migration.stageCatalog',
  state: 'conidiad.migration.catalogState'
}

export function stageRemoteConidiadMigrationCatalog(
  pairingCode: string,
  manifest: ConidiadMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<ConidiadMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'stage', manifest, options)
}

/** Expected blobs make the destination refuse incomplete commits. */
export async function commitRemoteConidiadMigrationCatalog(
  pairingCode: string,
  manifest: ConidiadMigrationManifest,
  options: CatalogRequestOptions & {
    expectedBlobs?: readonly ConidiadMigrationBlobDescriptor[]
  } = {}
): Promise<ConidiadMigrationCatalogState> {
  const result = await request(pairingCode, 'commit', manifest, options, options.expectedBlobs)
  return parseConidiadMigrationCatalogState(result, manifest)
}

export function readRemoteConidiadMigrationCatalogState(
  pairingCode: string,
  manifest: ConidiadMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<ConidiadMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'state', manifest, options)
}

export async function abortRemoteConidiadMigrationCatalog(
  pairingCode: string,
  manifest: ConidiadMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<ConidiadMigrationCatalogAbortResult> {
  const result = await request(pairingCode, 'abort', manifest, options)
  const parsed = parseConidiadMigrationCatalogAbortResult(result, manifest)
  // Older already-absent replies prove no durability, unlike real aborts.
  if (parsed.state === 'absent' && !parsed.aborted && parsed.durableAbsent !== true) {
    throw new Error('conidiad_migration_abort_durability_unverifiable:destination_update_required')
  }
  return parsed
}

async function requestCatalogState(
  pairingCode: string,
  operation: Exclude<ConidiadCatalogMigrationOperation, 'abort'>,
  manifest: ConidiadMigrationManifest,
  options: CatalogRequestOptions
): Promise<ConidiadMigrationCatalogState> {
  const result = await request(pairingCode, operation, manifest, options)
  return parseConidiadMigrationCatalogState(result, manifest)
}

async function request(
  pairingCode: string,
  operation: ConidiadCatalogMigrationOperation,
  manifest: ConidiadMigrationManifest,
  options: CatalogRequestOptions,
  expectedBlobs: readonly ConidiadMigrationBlobDescriptor[] = []
): Promise<unknown> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('conidiad_migration_pairing_code_invalid')
  }
  // Preserve exact { manifest } wire shape for blob-free and SSH moves.
  const params = expectedBlobs.length > 0 ? { manifest, expectedBlobs } : { manifest }
  // Validation-size limits can exceed sealed-frame capacity; reject before the host closes the socket.
  assertConidiadMigrationRequestFits(params)
  const imports = operation === 'stage' || operation === 'commit'
  const carriesExtraAgentArgs =
    imports &&
    (manifest.payload.dormantState?.automations ?? []).some((automation) =>
      hasExtraAgentArgs(automation.extraAgentArgs)
    )
  // An older host would drop the blob a manifest names and import without its rows.
  const requiredBlobs = imports
    ? [...expectedBlobs, ...conidiadMigrationManifestBlobs(manifest)]
    : expectedBlobs
  const response = await sendSupportedMigrationRequest(
    pairing,
    METHOD_BY_OPERATION[operation],
    params,
    options,
    carriesExtraAgentArgs,
    // Recheck source capabilities on every operation; older hosts may misparse non-SSH sources.
    requiredConidiadMigrationSourceCapability(manifest.source),
    // Hosts without blob capability would strip expectedBlobs and commit unchecked.
    (capabilities) => {
      if (
        imports &&
        (manifest.payload.dormantState?.automations ?? []).some((automation) =>
          hasModernAutomationLaunchSetup(automationCanonicalLaunchSetup(automation))
        ) &&
        !capabilities.includes(AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY)
      ) {
        throw new Error(
          'Update Conidia on the destination host to keep automation agent launch settings.'
        )
      }
      const unsupported = findUnsupportedMigrationBlobKind(requiredBlobs, capabilities)
      if (unsupported) {
        throw new Error(conidiadMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`conidiad_migration_${operation}_failed:${response.error.message}`)
  }
  return response.result
}
