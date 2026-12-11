import { dirname, join } from 'node:path'
import {
  CONIDIAD_TEMPLATE_TARGETS_DIR,
  isConidiadExecutableArtifact,
  conidiadArtifactFilenames,
  conidiadTemplateCommonFilenames,
  conidiadTemplatePackagedRipgrep,
  conidiadTemplateTargetFilenames
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import {
  conidiadStandaloneArtifactFilenames,
  conidiadStandaloneTemplateCommonFilenames,
  conidiadStandaloneTemplateTargetFilenames
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-artifacts'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import type { ArtifactSource, ExpectedSha256 } from './conidiad-artifact-source-verification'
import {
  isStandaloneBunTemplateManifest,
  type ConidiadTemplateManifest
} from './conidiad-template-manifest'
import { ConidiadHostUnsupportedError } from '../diagnostics/conidiad-host-unavailable'

export function resolveTemplateArtifactSources(
  templateDir: string,
  target: NodeRuntimeTarget,
  manifest: ConidiadTemplateManifest,
  mobileWebAssets: readonly string[]
): ArtifactSource[] {
  const targetDir = join(templateDir, CONIDIAD_TEMPLATE_TARGETS_DIR, target)
  const targetManifest = manifest.targets[target]
  if (!targetManifest) {
    if (isStandaloneBunTemplateManifest(manifest) && target === 'linux-x64-glibc217') {
      throw new ConidiadHostUnsupportedError(
        'This host has Linux glibc below 2.28, which the standalone Conidia server does not support (minimum glibc 2.28 required).'
      )
    }
    throw new ConidiadHostUnsupportedError(`Packaged conidiad template does not support ${target}`)
  }
  const packagedRipgrep = conidiadTemplatePackagedRipgrep(
    manifest.schemaVersion,
    target,
    targetManifest.packagedRipgrep
  )
  const standalone = isStandaloneBunTemplateManifest(manifest)
  const shared = manifest.packagedCommonPaths
  const targetFiles = new Set(
    standalone
      ? conidiadStandaloneTemplateTargetFilenames(target)
      : conidiadTemplateTargetFilenames(target)
  )
  const allFilenames = standalone
    ? conidiadStandaloneArtifactFilenames(target, mobileWebAssets)
    : conidiadArtifactFilenames(target, mobileWebAssets)
  const required = allFilenames.map((filename) => {
    const rel = shared && Object.hasOwn(shared, filename) ? shared[filename] : undefined
    const root =
      rel || filename === packagedRipgrep
        ? dirname(templateDir)
        : targetFiles.has(filename)
          ? targetDir
          : templateDir
    return {
      filename,
      path: join(root, ...(rel ?? filename).split('/')),
      executable: isConidiadExecutableArtifact(filename)
    }
  })
  if (!targetManifest.browserName) {
    return required
  }
  return [
    ...required,
    {
      filename: targetManifest.browserName,
      path: join(
        targetManifest.packagedBrowser ? dirname(templateDir) : targetDir,
        targetManifest.browserName
      ),
      executable: true
    }
  ]
}

export function resolveExpectedTemplateSha256(
  target: NodeRuntimeTarget,
  manifest: ConidiadTemplateManifest,
  mobileWebAssets: readonly string[]
): Map<string, ExpectedSha256> {
  const targetManifest = manifest.targets[target]
  if (!targetManifest) {
    if (isStandaloneBunTemplateManifest(manifest) && target === 'linux-x64-glibc217') {
      throw new ConidiadHostUnsupportedError(
        'This host has Linux glibc below 2.28, which the standalone Conidia server does not support (minimum glibc 2.28 required).'
      )
    }
    throw new ConidiadHostUnsupportedError(`Packaged conidiad template does not support ${target}`)
  }
  const standalone = isStandaloneBunTemplateManifest(manifest)
  const expected = new Map<string, ExpectedSha256>()
  const commonFiles = standalone
    ? conidiadStandaloneTemplateCommonFilenames(mobileWebAssets)
    : conidiadTemplateCommonFilenames(mobileWebAssets)
  for (const filename of commonFiles) {
    const sha256 = manifest.commonSha256[filename]
    if (!sha256) {
      throw new Error(`Packaged conidiad template manifest omits ${filename}`)
    }
    expected.set(filename, { sha256, label: `conidiad template ${filename}` })
  }
  const targetFiles = standalone
    ? conidiadStandaloneTemplateTargetFilenames(target)
    : conidiadTemplateTargetFilenames(target)
  for (const filename of targetFiles) {
    const sha256 = targetManifest.files[filename]
    if (!sha256) {
      throw new Error(`Packaged conidiad template manifest omits ${target} ${filename}`)
    }
    expected.set(filename, { sha256, label: `${target} ${filename}` })
  }
  if (targetManifest.browserName && targetManifest.browserSha256) {
    if (expected.has(targetManifest.browserName)) {
      throw new Error(`Packaged conidiad template ${target} browser name collides with a slot file`)
    }
    expected.set(targetManifest.browserName, {
      sha256: targetManifest.browserSha256,
      label: `${target} browser`
    })
  }
  return expected
}
