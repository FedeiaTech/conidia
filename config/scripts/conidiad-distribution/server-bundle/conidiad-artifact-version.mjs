import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CONIDIAD_VERSION,
  conidiadArtifactFilenames
} from '../../../../src/shared/remote-runtime/conidiad-distribution/conidiad-artifacts.ts'
import { conidiadStandaloneArtifactFilenames } from '../../../../src/shared/remote-runtime/conidiad-distribution/conidiad-standalone-artifacts.ts'
import { readConidiadMobileWebAssetFilenames } from './conidiad-mobile-web-bundle.mjs'

/** The runtime enters through `.runtime-node`'s executableSha256 string, never its bytes (design D2). */
export function computeConidiadFullVersion(
  artifactDir,
  { target, agentBrowserFilename, standalone = false }
) {
  const hash = createHash('sha256')
  const filenames = standalone
    ? conidiadStandaloneArtifactFilenames(target, readConidiadMobileWebAssetFilenames(artifactDir))
    : conidiadArtifactFilenames(target, readConidiadMobileWebAssetFilenames(artifactDir))
  for (const filename of filenames) {
    const artifactPath = join(artifactDir, filename)
    if (!existsSync(artifactPath)) {
      const manifestFile = standalone
        ? 'src/shared/remote-runtime/conidiad-distribution/conidiad-standalone-artifacts.ts'
        : 'src/shared/remote-runtime/conidiad-distribution/conidiad-artifacts.ts'
      throw new Error(
        `conidiad declares ${filename} in ${standalone ? 'STANDALONE_COMMON_FILES' : 'CONIDIAD_ARTIFACTS'} ` +
          `but never emitted it. Add the build step, or drop it from ${manifestFile}.`
      )
    }
    hash.update(readFileSync(artifactPath))
  }
  if (agentBrowserFilename && existsSync(join(artifactDir, agentBrowserFilename))) {
    hash.update(readFileSync(join(artifactDir, agentBrowserFilename)))
  }
  return `${CONIDIAD_VERSION}+${hash.digest('hex').slice(0, 12)}`
}
