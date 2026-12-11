import { expect, it } from 'vitest'
import {
  CONIDIAD_LAUNCHER_FILENAME,
  CONIDIAD_NATIVE_CHAT_VISUALS_ARTIFACTS,
  CONIDIAD_RIPGREP_LICENSE_ARTIFACTS,
  CONIDIAD_SERVER_ENTRY_FILENAME,
  conidiadRipgrepArtifact,
  conidiadTemplateCommonFilenames,
  conidiadTemplatePackagedRipgrep
} from './conidiad-artifacts'
import { conidiadStandaloneTemplateCommonFilenames } from './conidiad-standalone-artifacts'

function rootWorkerEntries(filenames: string[]): string[] {
  return filenames.filter((name) => !name.includes('/') && name.endsWith('.js')).sort()
}

// A misnamed or missing entry here only surfaces as "entry not found" when a worker
// first spawns on a remote host (the list named computer-use-sidecar-entry.js,
// which no build emits; the bundles emit computer-sidecar.js).
it('standalone slots ship exactly the Node slots’ worker entries', () => {
  const nodeWorkers = rootWorkerEntries(conidiadTemplateCommonFilenames([])).filter(
    // The compiled conidiad binary replaces the launcher and server bundles.
    (name) => name !== CONIDIAD_LAUNCHER_FILENAME && name !== CONIDIAD_SERVER_ENTRY_FILENAME
  )
  expect(rootWorkerEntries(conidiadStandaloneTemplateCommonFilenames([]))).toEqual(nodeWorkers)
})

// The build stages resources/licenses/ripgrep verbatim; a stale name here (the list
// used to declare ripgrep/licenses/COPYING) breaks full artifact hashing at build time.
it('standalone slots list exactly the staged ripgrep license files', () => {
  expect(
    conidiadStandaloneTemplateCommonFilenames([]).filter((name) =>
      name.startsWith('ripgrep/licenses/')
    )
  ).toEqual([...CONIDIAD_RIPGREP_LICENSE_ARTIFACTS])
})

// Same staging, same risk: the list used to declare native-chat-visuals/*.png files
// that no longer exist in resources/native-chat-visuals.
it('standalone slots list exactly the staged native-chat-visuals files', () => {
  expect(
    conidiadStandaloneTemplateCommonFilenames([]).filter((name) =>
      name.startsWith('native-chat-visuals/')
    )
  ).toEqual([...CONIDIAD_NATIVE_CHAT_VISUALS_ARTIFACTS])
})

// Desktop packaging deduplicates ripgrep in every template; a schema-6 standalone
// manifest must stay referenceable or the post-compaction verify refuses the app.
it('accepts packaged ripgrep references for schema 5 and standalone schema 6', () => {
  for (const schemaVersion of [5, 6]) {
    expect(conidiadTemplatePackagedRipgrep(schemaVersion, 'darwin-arm64', true)).toBe(
      conidiadRipgrepArtifact('darwin-arm64')
    )
  }
  expect(() => conidiadTemplatePackagedRipgrep(3, 'darwin-arm64', true)).toThrow(
    /Invalid packaged ripgrep/
  )
})
