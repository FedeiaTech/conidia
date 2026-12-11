import { readFileSync } from 'node:fs'
import path from 'node:path'
import { buildSync } from 'esbuild'
import { describe, expect, it } from 'vitest'
import {
  createLayoutOwnerBanner,
  resolvesLayoutOwnerBeforeModules
} from '../../../config/build-plugins/layout-owner-banner'
import { createMainEntryPostBanner } from '../../../config/build-plugins/main-entry-post-banner'
import { MAIN_BUILD_ENTRY_POINTS } from '../../../config/build-plugins/main-build-entry-points'
import { resolveHostLayoutOwner, settleServerLayoutOwnerEnv } from './host-layout-owner'

type Env = Record<string, string | undefined>

function runBanner(input: {
  argv: string[]
  env: Env
  flag?: string
  buildEnabled?: boolean
}): Env {
  const env = { ...input.env }
  const fakeRequire = (id: string): unknown => {
    if (id === 'node:path') {
      return path
    }
    if (id === 'electron') {
      return { app: { isPackaged: true, getPath: () => '/user-data', getName: () => 'Conidia' } }
    }
    if (id === 'node:fs') {
      return {
        readFileSync: () => {
          if (input.flag === undefined) {
            throw new Error('ENOENT')
          }
          return input.flag
        }
      }
    }
    throw new Error(`unexpected require ${id}`)
  }
  const fakeProcess = { env, argv: input.argv, platform: 'darwin' }
  new Function(
    'require',
    'process',
    'globalThis',
    'console',
    createLayoutOwnerBanner(input.buildEnabled ?? true)
  )(fakeRequire, fakeProcess, {}, { warn: () => {} })
  return env
}

describe('host layout owner', () => {
  it('resolves in the Electron banner exactly as conidiad and the desktop resolver do', () => {
    const envs: Env[] = [
      {},
      { CONIDIA_LAYOUT_OWNER: 'main' },
      { CONIDIA_LAYOUT_OWNER: 'window' },
      { CONIDIA_LAYOUT_OWNER: 'bogus' },
      { CONIDIA_SERVER_LAYOUT_OWNER: 'main' },
      { CONIDIA_LAYOUT_OWNER: '', CONIDIA_SERVER_LAYOUT_OWNER: '' },
      { CONIDIA_LAYOUT_OWNER: 'main', CONIDIA_SERVER_LAYOUT_OWNER: 'window' },
      // A parent's resolved value is never this host's.
      { CONIDIA_LAYOUT_OWNER_RESOLVED: 'main' }
    ]
    for (const [buildEnabled, server] of [false, true].flatMap((b) => [
      [b, false],
      [b, true]
    ])) {
      for (const flag of [undefined, 'main\n', 'window', 'junk']) {
        for (const env of envs) {
          const expected = resolveHostLayoutOwner({
            server,
            env,
            readFlag: () => flag,
            buildEnabled
          }).owner
          // A shipped build never takes the new path, whatever its setting says.
          if (!buildEnabled) {
            expect(expected).toBe('window')
          }
          // Electron's own flag, and the CLI form preflight normalizes later (serve-mode-argv.ts).
          const argvs = server
            ? [
                ['conidia', '--serve'],
                ['Conidia', 'serve', '--json']
              ]
            : [['conidia']]
          for (const argv of argvs) {
            const settled = runBanner({ argv, env, flag, buildEnabled })
            expect(
              settled.CONIDIA_LAYOUT_OWNER_RESOLVED,
              JSON.stringify({ argv, flag, env, buildEnabled })
            ).toBe(expected)
          }
          if (server) {
            const conidiadEnv = { ...env }
            settleServerLayoutOwnerEnv(conidiadEnv, buildEnabled)
            expect(conidiadEnv.CONIDIA_LAYOUT_OWNER_RESOLVED).toBe(expected)
            expect(conidiadEnv.CONIDIA_LAYOUT_OWNER).toBeUndefined()
          }
        }
      }
    }
    // A desktop that turned the new path on never flips the server it starts.
    expect(
      runBanner({
        argv: ['conidia', '--serve'],
        env: { CONIDIA_LAYOUT_OWNER: 'main', CONIDIA_LAYOUT_OWNER_RESOLVED: 'main' },
        flag: 'main'
      }).CONIDIA_LAYOUT_OWNER_RESOLVED
    ).toBe('window')
  })

  it('resolves before index.js loads any chunk that could hold the switch module', () => {
    const banner = createMainEntryPostBanner(
      { fileName: 'index.js', moduleIds: [MAIN_BUILD_ENTRY_POINTS.index] },
      () => ''
    )
    expect(resolvesLayoutOwnerBeforeModules(`${banner}require("./chunks/shared.js")`)).toBe(true)
    expect(resolvesLayoutOwnerBeforeModules(`require("./chunks/shared.js")\n${banner}`)).toBe(false)
  })

  it('settles in conidiad before anything imports the switch module', () => {
    // Every import conidiad's entry runs up to and including the claim: esbuild evaluates them in order.
    const conidiadMain = path.resolve(__dirname, '../conidiad/main.ts')
    const specifiers = [
      ...readFileSync(conidiadMain, 'utf8').matchAll(/^import\s[^']*?'([^']+)'/gm)
    ].map((match) => match[1])
    const claimIndex = specifiers.indexOf('../layout-owner/server-layout-owner-claim')
    expect(claimIndex).toBeGreaterThan(-1)
    for (const specifier of specifiers.slice(0, claimIndex + 1)) {
      const { metafile } = buildSync({
        entryPoints: [
          specifier.startsWith('.') ? path.resolve(path.dirname(conidiadMain), specifier) : specifier
        ],
        bundle: true,
        platform: 'node',
        packages: 'external',
        write: false,
        metafile: true,
        logLevel: 'silent'
      })
      expect(
        Object.keys(metafile.inputs).filter((input) => input.includes('layout-owner-switch'))
      ).toEqual([])
    }
  })
})
