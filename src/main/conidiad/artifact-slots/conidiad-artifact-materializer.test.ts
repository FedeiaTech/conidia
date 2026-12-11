import { createHash } from 'node:crypto'
import type * as NodeFs from 'node:fs'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  pinnedNodeRuntimeAsset,
  type NodeRuntimeTarget
} from '../../../shared/node-runtime/node-runtime-pin'
import {
  CONIDIAD_MOBILE_WEB_MANIFEST,
  CONIDIAD_NODE_RUNTIME_MARKER_FILENAME,
  CONIDIAD_SERVER_TARGET_FILENAME,
  CONIDIAD_TEMPLATE_MANIFEST_FILENAME,
  CONIDIAD_TEMPLATE_TARGETS_DIR,
  conidiadRipgrepArtifact,
  conidiadTemplateCommonFilenames,
  conidiadTemplateTargetFilenames
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import {
  getAppEnvironment,
  hasAppEnvironment,
  setAppEnvironment,
  type AppEnvironment
} from '../../../shared/app-lifecycle/app-environment'
import {
  assembleConidiadArtifact,
  getConidiadTemplateCandidates,
  materializeConidiadArtifact,
  resetConidiadArtifactMaterializationsForTests
} from './conidiad-artifact-materializer'

const TARGET = 'linux-x64-glibc' as const
const PAGE_ASSETS = ['out/mobile-web/index.html']
const fileReads = vi.hoisted(() => ({ count: 0 }))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeFs>()
  return {
    ...actual,
    createReadStream: (...args: Parameters<typeof actual.createReadStream>) => {
      fileReads.count += 1
      return actual.createReadStream(...args)
    }
  }
})
const temporaryDirs: string[] = []

afterEach(() => {
  resetConidiadArtifactMaterializationsForTests()
  vi.clearAllMocks()
  for (const dir of temporaryDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function write(path: string, contents: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, contents)
}

const ManifestSchema = z
  .object({
    targets: z.record(
      z.string(),
      z.object({ files: z.record(z.string(), z.string()) }).passthrough()
    ),
    commonSha256: z.record(z.string(), z.string())
  })
  .passthrough()

function targetContents(target: NodeRuntimeTarget, filename: string): string {
  if (filename === CONIDIAD_SERVER_TARGET_FILENAME) {
    return `${target}\n`
  }
  if (filename === CONIDIAD_NODE_RUNTIME_MARKER_FILENAME) {
    return `${pinnedNodeRuntimeAsset(target).executableSha256}\n`
  }
  return `${target}:${filename}`
}

function commonContents(filename: string): string {
  if (filename === CONIDIAD_MOBILE_WEB_MANIFEST) {
    return JSON.stringify({ assets: [{ path: 'index.html' }] })
  }
  return filename === 'conidiad.js' ? 'conidiad-entry' : filename
}

function createTemplate(target: NodeRuntimeTarget = TARGET): {
  templateDir: string
  cacheRoot: string
} {
  const root = mkdtempSync(join(tmpdir(), 'conidiad-artifact-template-'))
  temporaryDirs.push(root)
  const templateDir = join(root, 'template')
  const cacheRoot = join(root, 'cache')
  const commonSha256: Record<string, string> = {}
  for (const filename of conidiadTemplateCommonFilenames(PAGE_ASSETS)) {
    write(join(templateDir, filename), commonContents(filename))
    commonSha256[filename] = sha256(join(templateDir, filename))
  }
  const targetDir = join(templateDir, CONIDIAD_TEMPLATE_TARGETS_DIR, target)
  const files: Record<string, string> = {}
  for (const filename of conidiadTemplateTargetFilenames(target)) {
    write(join(targetDir, filename), targetContents(target, filename))
    files[filename] = sha256(join(targetDir, filename))
  }
  write(join(targetDir, 'agent-browser-linux-x64'), 'browser')
  write(
    join(templateDir, CONIDIAD_TEMPLATE_MANIFEST_FILENAME),
    JSON.stringify({
      schemaVersion: 3,
      commonSha256,
      targets: {
        [target]: {
          files,
          browserName: 'agent-browser-linux-x64',
          browserSha256: sha256(join(targetDir, 'agent-browser-linux-x64'))
        }
      }
    })
  )
  return { templateDir, cacheRoot }
}

function rewriteManifest(
  templateDir: string,
  change: (manifest: z.infer<typeof ManifestSchema>) => void
): void {
  const manifestPath = join(templateDir, CONIDIAD_TEMPLATE_MANIFEST_FILENAME)
  const manifest = ManifestSchema.parse(JSON.parse(readFileSync(manifestPath, 'utf8')))
  change(manifest)
  write(manifestPath, JSON.stringify(manifest))
}

describe('assembleConidiadArtifact', () => {
  it.skipIf(process.platform === 'win32')(
    'restores executable modes from a template copied without them',
    async () => {
      const target = 'darwin-arm64' as const
      const fixture = createTemplate(target)
      const executables = [
        conidiadRipgrepArtifact(target),
        'node_modules/node-pty/build/Release/spawn-helper'
      ]
      for (const filename of executables) {
        chmodSync(join(fixture.templateDir, CONIDIAD_TEMPLATE_TARGETS_DIR, target, filename), 0o644)
      }
      const artifactDir = await assembleConidiadArtifact({ ...fixture, target })
      for (const filename of executables) {
        expect(statSync(join(artifactDir, filename)).mode & 0o777).toBe(0o755)
      }
    }
  )

  it('rejects a packaged native file that does not match its manifest', async () => {
    const fixture = createTemplate()
    write(
      join(
        fixture.templateDir,
        CONIDIAD_TEMPLATE_TARGETS_DIR,
        TARGET,
        'node_modules/node-pty/build/Release/pty.node'
      ),
      'corrupted'
    )

    await expect(assembleConidiadArtifact({ ...fixture, target: TARGET })).rejects.toThrow(
      'node_modules/node-pty/build/Release/pty.node checksum mismatch'
    )
  })

  it('refuses a template page asset name that escapes the slot', async () => {
    const fixture = createTemplate()
    rewriteManifest(fixture.templateDir, (manifest) => {
      manifest.commonSha256['out/mobile-web/../../escape.js'] = sha256(
        join(fixture.templateDir, 'out/mobile-web/index.html')
      )
    })
    await expect(assembleConidiadArtifact({ ...fixture, target: TARGET })).rejects.toThrow(
      'unsafe page asset: out/mobile-web/../../escape.js'
    )
  })

  it('rejects a self-consistent target marker for a different native slot', async () => {
    const fixture = createTemplate()
    const targetPath = join(
      fixture.templateDir,
      CONIDIAD_TEMPLATE_TARGETS_DIR,
      TARGET,
      CONIDIAD_SERVER_TARGET_FILENAME
    )
    write(targetPath, 'linux-x64-musl\n')
    rewriteManifest(fixture.templateDir, (manifest) => {
      manifest.targets[TARGET]!.files[CONIDIAD_SERVER_TARGET_FILENAME] = sha256(targetPath)
    })

    await expect(assembleConidiadArtifact({ ...fixture, target: TARGET })).rejects.toThrow(
      'target identity does not match'
    )
  })

  it('rejects a self-consistent runtime reference to another Node', async () => {
    const fixture = createTemplate()
    const markerPath = join(
      fixture.templateDir,
      CONIDIAD_TEMPLATE_TARGETS_DIR,
      TARGET,
      CONIDIAD_NODE_RUNTIME_MARKER_FILENAME
    )
    write(markerPath, `${'0'.repeat(64)}\n`)
    rewriteManifest(fixture.templateDir, (manifest) => {
      manifest.targets[TARGET]!.files[CONIDIAD_NODE_RUNTIME_MARKER_FILENAME] = sha256(markerPath)
    })

    await expect(assembleConidiadArtifact({ ...fixture, target: TARGET })).rejects.toThrow(
      'does not reference the pinned Node'
    )
  })

  it('repairs corrupt artifacts beside the old entry and reuses the repair', async () => {
    const fixture = createTemplate()
    const first = await assembleConidiadArtifact({ ...fixture, target: TARGET })
    write(join(first, 'conidiad.js'), 'corrupted-cache-entry')

    const repaired = await assembleConidiadArtifact({ ...fixture, target: TARGET })
    expect(repaired).not.toBe(first)
    expect(readFileSync(join(repaired, 'conidiad.js'))).toEqual(
      readFileSync(join(fixture.templateDir, 'conidiad.js'))
    )
    expect(await assembleConidiadArtifact({ ...fixture, target: TARGET })).toBe(repaired)
    expect(readFileSync(join(first, 'conidiad.js'), 'utf8')).toBe('corrupted-cache-entry')
  })

  // Desktop templates omit drivers; the app's resources copy must still reach the slot.
  it("copies the app's own driver into the slot when the template references it", async () => {
    const fixture = createTemplate()
    renameSync(
      join(fixture.templateDir, CONIDIAD_TEMPLATE_TARGETS_DIR, TARGET, 'agent-browser-linux-x64'),
      join(dirname(fixture.templateDir), 'agent-browser-linux-x64')
    )
    rewriteManifest(fixture.templateDir, (manifest) => {
      Object.assign(manifest.targets[TARGET]!, { packagedBrowser: true })
    })

    const artifactDir = await assembleConidiadArtifact({ ...fixture, target: TARGET })

    expect(readFileSync(join(artifactDir, 'agent-browser-linux-x64'), 'utf8')).toBe('browser')
  })
})

describe('assembleConidiadArtifact verification record', () => {
  // Move the clock beyond fixture writes so signatures count as settled.
  const later = (): number => Date.now() + 60_000

  async function assembleUntilSlotRecorded(fixture: {
    templateDir: string
    cacheRoot: string
  }): Promise<string> {
    const first = await assembleConidiadArtifact({
      ...fixture,
      target: TARGET,
      now: later,
      trustVerificationRecord: true
    })
    expect(
      await assembleConidiadArtifact({
        ...fixture,
        target: TARGET,
        now: later,
        trustVerificationRecord: true
      })
    ).toBe(first)
    return first
  }

  it('hashes again when a template file is rewritten in place at the same size', async () => {
    const fixture = createTemplate()
    await assembleUntilSlotRecorded(fixture)
    const templateEntry = join(fixture.templateDir, 'conidiad.js')
    writeFileSync(templateEntry, 'conidiad-ENTRY')

    await expect(
      assembleConidiadArtifact({
        ...fixture,
        target: TARGET,
        now: later,
        trustVerificationRecord: true
      })
    ).rejects.toThrow('conidiad template conidiad.js checksum mismatch')
  })

  it('hashes again when the manifest no longer lists the recorded digest', async () => {
    const fixture = createTemplate()
    await assembleUntilSlotRecorded(fixture)
    rewriteManifest(fixture.templateDir, (manifest) => {
      manifest.commonSha256['conidiad.js'] = 'f'.repeat(64)
    })

    await expect(
      assembleConidiadArtifact({
        ...fixture,
        target: TARGET,
        now: later,
        trustVerificationRecord: true
      })
    ).rejects.toThrow('conidiad template conidiad.js checksum mismatch')
  })

  it('repairs a recorded slot whose file was rewritten in place at the same size', async () => {
    const fixture = createTemplate()
    const slot = await assembleUntilSlotRecorded(fixture)
    writeFileSync(join(slot, 'conidiad.js'), 'conidiad-ENTRY')

    const repaired = await assembleConidiadArtifact({
      ...fixture,
      target: TARGET,
      now: later,
      trustVerificationRecord: true
    })
    expect(repaired).toBe(`${slot}.repair-1`)
    expect(readFileSync(join(repaired, 'conidiad.js'), 'utf8')).toBe('conidiad-entry')
  })
})

describe('materializeConidiadArtifact cancellation', () => {
  it('detaches a cancelled caller without cancelling the shared cache fill', async () => {
    const fixture = createTemplate()
    const first = new AbortController()
    const one = materializeConidiadArtifact(TARGET, { ...fixture, signal: first.signal })
    const two = materializeConidiadArtifact(TARGET, fixture)
    first.abort(new Error('first cancelled'))
    await expect(one).rejects.toThrow('first cancelled')
    const artifact = await two
    expect(readFileSync(join(artifact, 'conidiad.js'), 'utf8')).toBe('conidiad-entry')
  })
})

describe('packaged template lookup', () => {
  const originalResourcesPath = process.resourcesPath
  const originalTemplatePath = process.env.CONIDIA_CONIDIAD_TEMPLATE_PATH
  let previousEnvironment: AppEnvironment | null = null

  afterEach(() => {
    Object.defineProperty(process, 'resourcesPath', {
      value: originalResourcesPath,
      configurable: true,
      writable: true
    })
    if (originalTemplatePath === undefined) {
      delete process.env.CONIDIA_CONIDIAD_TEMPLATE_PATH
    } else {
      process.env.CONIDIA_CONIDIAD_TEMPLATE_PATH = originalTemplatePath
    }
    if (previousEnvironment) {
      setAppEnvironment(previousEnvironment)
    }
  })

  function installPackagedApp(target: NodeRuntimeTarget = TARGET): {
    resourcesDir: string
    userData: string
  } {
    const fixture = createTemplate(target)
    const root = dirname(fixture.templateDir)
    const resourcesDir = join(root, 'Resources')
    mkdirSync(resourcesDir)
    renameSync(fixture.templateDir, join(resourcesDir, 'conidiad-template'))
    const userData = join(root, 'userData')
    delete process.env.CONIDIA_CONIDIAD_TEMPLATE_PATH
    Object.defineProperty(process, 'resourcesPath', {
      value: resourcesDir,
      configurable: true,
      writable: true
    })
    previousEnvironment = hasAppEnvironment() ? getAppEnvironment() : null
    setAppEnvironment({
      getPath: () => userData,
      getAppPath: () => join(resourcesDir, 'app.asar'),
      getVersion: () => '0.0.0-test',
      isPackaged: () => true,
      onWillQuit: () => {},
      exit: () => {},
      getAppMetrics: () => []
    })
    return { resourcesDir, userData }
  }

  it('materializes from Resources/conidiad-template into userData with no explicit paths', async () => {
    const { resourcesDir, userData } = installPackagedApp()

    expect(getConidiadTemplateCandidates()[0]).toBe(join(resourcesDir, 'conidiad-template'))
    const artifact = await materializeConidiadArtifact(TARGET)
    expect(dirname(dirname(artifact))).toBe(join(userData, 'conidiad-artifacts'))
    expect(readFileSync(join(artifact, 'conidiad.js'), 'utf8')).toBe('conidiad-entry')
  })

  it('materializes schemaVersion 5 deduplicated common files and darwin ripgrep from Resources/', async () => {
    const darwinTarget: NodeRuntimeTarget = 'darwin-arm64'
    const { resourcesDir } = installPackagedApp(darwinTarget)
    const templateDir = join(resourcesDir, 'conidiad-template')
    const manifestPath = join(templateDir, CONIDIAD_TEMPLATE_MANIFEST_FILENAME)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

    const sharedMobileManifest = join(
      resourcesDir,
      'app.asar.unpacked',
      ...CONIDIAD_MOBILE_WEB_MANIFEST.split('/')
    )
    mkdirSync(dirname(sharedMobileManifest), { recursive: true })
    renameSync(join(templateDir, ...CONIDIAD_MOBILE_WEB_MANIFEST.split('/')), sharedMobileManifest)

    const darwinRipgrepRel = 'ripgrep/darwin-arm64/rg'
    const sharedRipgrep = join(resourcesDir, ...darwinRipgrepRel.split('/'))
    mkdirSync(dirname(sharedRipgrep), { recursive: true })
    renameSync(
      join(
        templateDir,
        CONIDIAD_TEMPLATE_TARGETS_DIR,
        darwinTarget,
        ...darwinRipgrepRel.split('/')
      ),
      sharedRipgrep
    )

    manifest.schemaVersion = 5
    manifest.packagedCommonPaths = {
      [CONIDIAD_MOBILE_WEB_MANIFEST]: `app.asar.unpacked/${CONIDIAD_MOBILE_WEB_MANIFEST}`
    }
    manifest.targets[darwinTarget].packagedRipgrep = true
    writeFileSync(manifestPath, JSON.stringify(manifest))

    const artifact = await materializeConidiadArtifact(darwinTarget)
    expect(readFileSync(join(artifact, ...CONIDIAD_MOBILE_WEB_MANIFEST.split('/')), 'utf8')).toBe(
      readFileSync(sharedMobileManifest, 'utf8')
    )
    expect(readFileSync(join(artifact, ...darwinRipgrepRel.split('/')), 'utf8')).toBe(
      readFileSync(sharedRipgrep, 'utf8')
    )
  })

  it('rejects packagedCommonPaths entries outside allowed Resources/ prefixes', async () => {
    const { resourcesDir } = installPackagedApp()
    const manifestPath = join(
      resourcesDir,
      'conidiad-template',
      CONIDIAD_TEMPLATE_MANIFEST_FILENAME
    )
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    manifest.schemaVersion = 5
    manifest.packagedCommonPaths = {
      [CONIDIAD_MOBILE_WEB_MANIFEST]: 'app.asar.unpacked/out/mobile-web/../../secret'
    }
    writeFileSync(manifestPath, JSON.stringify(manifest))

    await expect(materializeConidiadArtifact(TARGET)).rejects.toThrow(
      /invalid packagedCommonPaths entry/
    )
  })
})
