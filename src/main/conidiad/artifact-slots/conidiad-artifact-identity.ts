import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  CONIDIAD_MOBILE_WEB_MANIFEST,
  CONIDIAD_SERVER_TARGET_FILENAME,
  CONIDIAD_VERSION,
  conidiadArtifactFilenames,
  conidiadMobileWebAssetFilenames
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { conidiadStandaloneArtifactFilenames } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-artifacts'
import {
  COMPAT_SERVER_TARGETS,
  SERVER_TARGETS
} from '../../../shared/node-runtime/node-runtime-pin'
import { conidiadAgentBrowserNativeName } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-agent-browser-name'

/** Hash installed bytes in the build's order; a version marker is not proof of delivery. */
export async function readConidiadArtifactIdentity(directory: string): Promise<string> {
  const hash = createHash('sha256')
  for (const filename of await listConidiadArtifactFilenames(directory)) {
    for await (const chunk of createReadStream(join(directory, filename))) {
      hash.update(chunk)
    }
  }
  return `${CONIDIAD_VERSION}+${hash.digest('hex').slice(0, 12)}`
}

/** The installed files the artifact identity covers, in the build's order. */
export async function listConidiadArtifactFilenames(directory: string): Promise<string[]> {
  const pathExists = (filename: string): Promise<boolean> =>
    access(join(directory, filename)).then(
      () => true,
      () => false
    )
  const standaloneBin = (await pathExists('conidiad.exe'))
    ? 'conidiad.exe'
    : (await pathExists('conidiad'))
      ? 'conidiad'
      : null
  if (standaloneBin) {
    if (
      (await pathExists(CONIDIAD_SERVER_TARGET_FILENAME)) &&
      (await pathExists(CONIDIAD_MOBILE_WEB_MANIFEST))
    ) {
      const target = z
        .enum([...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS])
        .parse((await readFile(join(directory, CONIDIAD_SERVER_TARGET_FILENAME), 'utf8')).trim())
      const platform = target.startsWith('win32-')
        ? 'win32'
        : target.startsWith('darwin-')
          ? 'darwin'
          : 'linux'
      const browser = conidiadAgentBrowserNativeName(
        platform,
        target.split('-')[1] ?? '',
        target.endsWith('-musl') ? 'musl' : 'glibc'
      )
      const filenames = conidiadStandaloneArtifactFilenames(
        target,
        conidiadMobileWebAssetFilenames(
          await readFile(join(directory, CONIDIAD_MOBILE_WEB_MANIFEST), 'utf8')
        )
      )
      if (await pathExists(browser)) {
        filenames.push(browser)
      }
      return filenames
    }
    const exeSuffix = standaloneBin.endsWith('.exe') ? '.exe' : ''
    const candidates = [
      standaloneBin,
      `bin/conidia-terminal-host${exeSuffix}`,
      `bin/conidia-sidecar${exeSuffix}`
    ]
    const present = await Promise.all(candidates.map(pathExists))
    return candidates.filter((_, index) => present[index])
  }
  const target = z
    .enum([...SERVER_TARGETS, ...COMPAT_SERVER_TARGETS])
    .parse((await readFile(join(directory, CONIDIAD_SERVER_TARGET_FILENAME), 'utf8')).trim())
  const platform = target.startsWith('win32-')
    ? 'win32'
    : target.startsWith('darwin-')
      ? 'darwin'
      : 'linux'
  const browser = conidiadAgentBrowserNativeName(
    platform,
    target.split('-')[1] ?? '',
    target.endsWith('-musl') ? 'musl' : 'glibc'
  )
  const filenames = conidiadArtifactFilenames(
    target,
    conidiadMobileWebAssetFilenames(await readFile(join(directory, CONIDIAD_MOBILE_WEB_MANIFEST), 'utf8'))
  )
  if (existsSync(join(directory, browser))) {
    filenames.push(browser)
  }
  return filenames
}
