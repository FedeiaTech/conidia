#!/usr/bin/env node
// Compile a standalone Bun `conidiad` binary backed by Rust `conidia-terminal-host` and `conidia-sidecar`
// so remote hosts need zero Node.js runtime or N-API (`node-pty` / `@parcel/watcher`) compatibility.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { build } from 'esbuild'
import {
  buildConidiadCli,
  CONIDIAD_BUNDLE_PLUGINS,
  CONIDIAD_CHILD_ENTRY_POINTS,
  CONIDIAD_COMMONJS_MODULE_OPTIONS,
  CONIDIAD_ENTRY_POINT,
  CONIDIAD_EXTERNAL_MODULES,
  CONIDIAD_SERVER_BUILD_TARGET,
  conidiadChildOutputFilename
} from './conidiad-entry-build.mjs'
import {
  CONIDIAD_CLI_ENTRY_FILENAME,
  CONIDIAD_CLI_PACKAGE_FILENAME,
  CONIDIAD_COMPUTER_USE_RUNTIME_ARTIFACTS,
  CONIDIAD_EMOJI_SHORTCODE_DATASET,
  CONIDIAD_MOBILE_WEB_MANIFEST,
  CONIDIAD_SERVER_TARGET_FILENAME,
  CONIDIAD_VERSION,
  CONIDIAD_VERSION_FILENAME,
  CONIDIAD_WINDOWS_CLI_LAUNCHER_FILENAME,
  conidiadRipgrepArtifact
} from '../../../../src/shared/remote-runtime/conidiad-distribution/conidiad-artifacts.ts'
import {
  agentBrowserDependencyBinaryPath,
  conidiadAgentBrowserNativeName
} from '../../../../src/shared/remote-runtime/conidiad-distribution/conidiad-agent-browser-name.ts'
import { computeConidiadFullVersion } from './conidiad-artifact-version.mjs'
import { stageConidiadLinearSdk } from './conidiad-linear-sdk-package.mjs'
import { stageConidiadMobileWebBundle } from './conidiad-mobile-web-bundle.mjs'
import { stageConidiadWindowsCliLauncher } from './conidiad-windows-cli-launcher.mjs'
import { stageConidiadWindowsProcessTree } from './conidiad-windows-process-tree.mjs'
import { stageConidiadWindowsSecurity } from './conidiad-windows-security.mjs'
import { resolveBuildSourceCommit } from '../../build-identity/build-source-commit.mjs'
import { verifyNativeBinaryFormat } from '../../native-build/native-binary-format.mjs'

const ROOT = join(import.meta.dirname, '../../..', '..')
const argv = process.argv.slice(2)

function argValue(flag) {
  const index = argv.indexOf(flag)
  return index !== -1 && index + 1 < argv.length ? argv[index + 1] : null
}

const SERVER_TARGET_TO_BUN_TARGET = {
  'darwin-arm64': 'bun-darwin-arm64',
  'darwin-x64': 'bun-darwin-x64',
  'linux-arm64-glibc': 'bun-linux-arm64',
  'linux-x64-glibc': 'bun-linux-x64',
  'linux-arm64-musl': 'bun-linux-arm64-musl',
  'linux-x64-musl': 'bun-linux-x64-musl',
  'win32-arm64': 'bun-windows-arm64',
  'win32-x64': 'bun-windows-x64'
}

const rawTarget = argValue('--target') ?? process.env.CONIDIAD_BUN_TARGET ?? null
const bunTarget = rawTarget ? (SERVER_TARGET_TO_BUN_TARGET[rawTarget] ?? rawTarget) : null
const enableAot = argv.includes('--aot') || process.env.CONIDIAD_BUN_AOT === '1'
const allowAotCodeFromDisk =
  argv.includes('--aot-allow-code-from-disk') ||
  process.env.CONIDIAD_BUN_AOT_ALLOW_CODE_FROM_DISK === '1'
const outDir = resolve(
  argValue('--out-dir') ??
    argValue('--out') ??
    process.env.CONIDIAD_BUN_OUT_DIR ??
    join(ROOT, 'out', 'conidiad-bun')
)
const shouldSmoke = argv.includes('--smoke')
const isWindowsTarget = bunTarget ? bunTarget.includes('windows') : process.platform === 'win32'
const targetPlatform = bunTarget
  ? bunTarget.includes('windows')
    ? 'win32'
    : bunTarget.includes('darwin')
      ? 'darwin'
      : 'linux'
  : process.platform
const targetArch = bunTarget ? (bunTarget.includes('arm64') ? 'arm64' : 'x64') : process.arch
function detectHostLinuxLibc() {
  if (process.platform !== 'linux') {
    return null
  }
  const report = process.report?.getReport?.()
  const header = report && typeof report === 'object' ? report.header : null
  return header && typeof header.glibcVersionRuntime === 'string' && header.glibcVersionRuntime
    ? 'glibc'
    : 'musl'
}

const hostLibc = detectHostLinuxLibc()
const targetLibc =
  targetPlatform === 'linux'
    ? bunTarget
      ? bunTarget.includes('musl')
        ? 'musl'
        : 'glibc'
      : (hostLibc ?? 'glibc')
    : null
const buildTargetKey = `${targetPlatform}-${targetArch}`
const serverTarget = targetPlatform === 'linux' ? `${buildTargetKey}-${targetLibc}` : buildTargetKey
const isHostTarget =
  targetPlatform === process.platform &&
  targetArch === process.arch &&
  (targetPlatform !== 'linux' || targetLibc === hostLibc)
const formatOptions = targetLibc ? { libc: targetLibc } : {}
const exeSuffix = isWindowsTarget ? '.exe' : ''
const conidiadBinPath = join(outDir, `conidiad${exeSuffix}`)

function resolveRustBinary(crateName, binName) {
  const filename = `${binName}${exeSuffix}`
  const explicitDir = process.env.CONIDIAD_RUST_BIN_DIR
  const targetQualified = [
    ...(explicitDir
      ? [join(explicitDir, serverTarget, filename), join(explicitDir, buildTargetKey, filename)]
      : []),
    join(ROOT, 'native', crateName, '.build', serverTarget, filename),
    join(ROOT, 'native', crateName, '.build', buildTargetKey, filename),
    ...(crateName === 'provider-exec'
      ? [join(ROOT, 'out', 'conidiad-prebuilds', serverTarget, 'provider-exec', filename)]
      : []),
    ...(crateName === 'journal-file-lock'
      ? [join(ROOT, 'out', 'conidiad-prebuilds', serverTarget, filename)]
      : [])
  ]
  const hostFallbacks = isHostTarget
    ? [
        ...(explicitDir ? [join(explicitDir, filename)] : []),
        join(ROOT, 'native', crateName, '.build', targetArch, filename),
        join(ROOT, 'native', crateName, '.build', filename),
        join(ROOT, 'native', crateName, 'target', 'release', filename),
        join(ROOT, 'native', crateName, 'target', 'debug', filename)
      ]
    : []
  return [...targetQualified, ...hostFallbacks].find((candidate) => existsSync(candidate)) ?? null
}

rmSync(outDir, { recursive: true, force: true })
mkdirSync(join(outDir, 'bin'), { recursive: true })

// 1. Compile the main `conidiad` executable via `bun build --compile`.
// Disable CWD `.env` and `bunfig.toml` autoloading so an untrusted working directory cannot inject preload scripts or env vars.
const bunExternalModules = [...CONIDIAD_EXTERNAL_MODULES, 'cpu-features']
const bunArgs = [
  'build',
  join(ROOT, CONIDIAD_ENTRY_POINT),
  '--compile',
  '--minify',
  '--no-compile-autoload-dotenv',
  '--no-compile-autoload-bunfig',
  ...(enableAot ? ['--aot', ...(allowAotCodeFromDisk ? ['--aot-allow-code-from-disk'] : [])] : []),
  '--outfile',
  conidiadBinPath,
  ...(bunTarget ? [`--target=${bunTarget}`] : []),
  ...bunExternalModules.flatMap((mod) => ['--external', mod])
]
const compileResult = spawnSync('bun', bunArgs, { cwd: ROOT, stdio: 'inherit' })
if (compileResult.status !== 0) {
  throw new Error(`bun build --compile failed with exit code ${compileResult.status ?? 'unknown'}`)
}
if (!isWindowsTarget) {
  chmodSync(conidiadBinPath, 0o755)
}
verifyNativeBinaryFormat(conidiadBinPath, targetPlatform, targetArch, formatOptions)

// 2. Stage sibling Rust & native helper binaries into `bin/`.
for (const [crateName, binName, required] of [
  ['conidia-terminal-host', 'conidia-terminal-host', true],
  ['conidia-sidecar', 'conidia-sidecar', true],
  ['journal-file-lock', 'journal-file-lock', true],
  ['provider-exec', 'conidia-provider-exec', !isWindowsTarget]
]) {
  let source = resolveRustBinary(crateName, binName)
  if (!source && crateName === 'journal-file-lock' && isHostTarget) {
    const buildLock = spawnSync(
      process.execPath,
      [join(ROOT, 'config/scripts/native-build/build-journal-file-lock.mjs')],
      { cwd: ROOT, stdio: 'inherit' }
    )
    if (buildLock.status === 0) {
      source = resolveRustBinary(crateName, binName)
    }
  }
  if (!source) {
    if (required) {
      throw new Error(
        `[build-conidiad-bun] Required native binary ${binName}${exeSuffix} not found for ${serverTarget}; build native/${crateName} or set CONIDIAD_RUST_BIN_DIR.`
      )
    }
    continue
  }
  const dest = join(outDir, 'bin', `${binName}${exeSuffix}`)
  copyFileSync(source, dest)
  if (!isWindowsTarget) {
    chmodSync(dest, 0o755)
  }
  verifyNativeBinaryFormat(dest, targetPlatform, targetArch, formatOptions)
}

// 3. Build child worker scripts flat beside `conidiad` and the bundled `conidia` CLI entry.
await Promise.all([
  ...Object.values(CONIDIAD_CHILD_ENTRY_POINTS).map((entry) =>
    build({
      ...CONIDIAD_COMMONJS_MODULE_OPTIONS,
      entryPoints: [join(ROOT, entry)],
      bundle: true,
      platform: 'node',
      target: CONIDIAD_SERVER_BUILD_TARGET,
      format: 'cjs',
      outfile: join(outDir, conidiadChildOutputFilename(entry)),
      external: CONIDIAD_EXTERNAL_MODULES,
      plugins: CONIDIAD_BUNDLE_PLUGINS,
      minify: true,
      sourcemap: false,
      define: {
        ...CONIDIAD_COMMONJS_MODULE_OPTIONS.define,
        'process.env.NODE_ENV': '"production"'
      },
      logLevel: 'error'
    })
  ),
  buildConidiadCli(join(outDir, CONIDIAD_CLI_ENTRY_FILENAME)),
  stageConidiadLinearSdk(ROOT, outDir)
])
const { version: cliVersion } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const cliPackagePath = join(outDir, CONIDIAD_CLI_PACKAGE_FILENAME)
mkdirSync(dirname(cliPackagePath), { recursive: true })
writeFileSync(
  cliPackagePath,
  `${JSON.stringify({ type: 'commonjs', private: true, version: cliVersion, commit: resolveBuildSourceCommit() })}\n`
)
writeFileSync(join(outDir, CONIDIAD_SERVER_TARGET_FILENAME), `${serverTarget}\n`)

// 3b. On Windows targets, stage N-API addons (`windows-process-tree.node`, `windows-security.node`) and `bin/conidia.exe`.
if (isWindowsTarget) {
  stageConidiadWindowsProcessTree(ROOT, outDir, buildTargetKey)
  stageConidiadWindowsSecurity(ROOT, outDir, buildTargetKey)
  stageConidiadWindowsCliLauncher(ROOT, outDir, buildTargetKey)
  verifyNativeBinaryFormat(
    join(outDir, ...CONIDIAD_WINDOWS_CLI_LAUNCHER_FILENAME.split('/')),
    'win32',
    targetArch
  )
}

// 4. Stage static runtime assets (emoji shortcodes, ripgrep + licenses, computer-use runtimes, mobile-web, native-chat visuals).
const emojiDest = join(outDir, CONIDIAD_EMOJI_SHORTCODE_DATASET)
mkdirSync(dirname(emojiDest), { recursive: true })
copyFileSync(
  createRequire(import.meta.url).resolve('emojibase-data/en/shortcodes/emojibase.json'),
  emojiDest
)
const [, ripgrepPlatform, ripgrepName] = conidiadRipgrepArtifact(buildTargetKey).split('/')
const ripgrepSrc = join(
  ROOT,
  'node_modules',
  '@vscode',
  'ripgrep-universal',
  'bin',
  ripgrepPlatform,
  ripgrepName
)
if (!existsSync(ripgrepSrc)) {
  throw new Error(
    `[build-conidiad-bun] Required ripgrep binary missing for ${serverTarget}: ${ripgrepSrc}`
  )
}
const ripgrepDir = join(outDir, 'ripgrep', ripgrepPlatform)
mkdirSync(ripgrepDir, { recursive: true })
const ripgrepDest = join(ripgrepDir, ripgrepName)
copyFileSync(ripgrepSrc, ripgrepDest)
if (!isWindowsTarget) {
  chmodSync(ripgrepDest, 0o755)
}
verifyNativeBinaryFormat(ripgrepDest, targetPlatform, targetArch, formatOptions)
cpSync(join(ROOT, 'resources', 'licenses', 'ripgrep'), join(outDir, 'ripgrep', 'licenses'), {
  recursive: true
})
cpSync(join(ROOT, 'resources', 'native-chat-visuals'), join(outDir, 'native-chat-visuals'), {
  recursive: true
})
for (const artifact of CONIDIAD_COMPUTER_USE_RUNTIME_ARTIFACTS) {
  mkdirSync(dirname(join(outDir, artifact)), { recursive: true })
  copyFileSync(join(ROOT, 'native', ...artifact.split('/')), join(outDir, ...artifact.split('/')))
}
let stagedAgentBrowserFilename = null
if (process.env.CONIDIAD_OMIT_AGENT_BROWSER === '0') {
  const browserLibc = targetLibc ?? 'glibc'
  const browserName = conidiadAgentBrowserNativeName(targetPlatform, targetArch, browserLibc)
  const browserSrc = join(
    ROOT,
    'node_modules',
    ...agentBrowserDependencyBinaryPath(targetPlatform, targetArch, browserLibc)
  )
  if (existsSync(browserSrc)) {
    const browserDest = join(outDir, browserName)
    copyFileSync(browserSrc, browserDest)
    if (!isWindowsTarget) {
      chmodSync(browserDest, 0o755)
    }
    verifyNativeBinaryFormat(browserDest, targetPlatform, targetArch, formatOptions)
    stagedAgentBrowserFilename = browserName
  }
}
if (existsSync(join(ROOT, 'out', 'mobile-web', 'manifest.json'))) {
  stageConidiadMobileWebBundle(outDir)
}

// Compute `.version` after all staged assets are in place.
let fullVersion
if (existsSync(join(outDir, CONIDIAD_MOBILE_WEB_MANIFEST))) {
  fullVersion = computeConidiadFullVersion(outDir, {
    target: serverTarget,
    agentBrowserFilename: stagedAgentBrowserFilename,
    standalone: true
  })
} else {
  // Match `listConidiadArtifactFilenames` / `readConidiadArtifactIdentity` fallback when mobile-web is absent.
  const exeSuffix = isWindowsTarget ? '.exe' : ''
  const artifactHash = createHash('sha256')
  for (const rel of [
    `conidiad${exeSuffix}`,
    `bin/conidia-terminal-host${exeSuffix}`,
    `bin/conidia-sidecar${exeSuffix}`
  ]) {
    const filePath = join(outDir, rel)
    if (existsSync(filePath)) {
      artifactHash.update(readFileSync(filePath))
    }
  }
  fullVersion = `${CONIDIAD_VERSION}+${artifactHash.digest('hex').slice(0, 12)}`
}
writeFileSync(join(outDir, CONIDIAD_VERSION_FILENAME), `${fullVersion}\n`)

console.log(
  `[build-conidiad-bun] Built Bun standalone conidiad in ${outDir} (target=${bunTarget ?? buildTargetKey})`
)

// 5. Optional end-to-end smoke test (boots the compiled binary from an empty temp cwd).
if (shouldSmoke) {
  if (!isHostTarget) {
    console.log(`[build-conidiad-bun] Skipping --smoke for non-host target ${serverTarget}.`)
    process.exit(0)
  }
  const isolatedCwd = mkdtempSync(join(tmpdir(), 'conidiad-bun-smoke-'))
  try {
    const expectedBuildHash = createHash('sha256')
      .update(readFileSync(conidiadBinPath))
      .digest('hex')
      .slice(0, 16)
    const versionCheck = spawnSync(conidiadBinPath, ['--version'], {
      cwd: isolatedCwd,
      encoding: 'utf8'
    })
    if (versionCheck.status !== 0 || versionCheck.stdout.trim() !== fullVersion) {
      throw new Error(
        `Version check failed (expected ${fullVersion}): status=${versionCheck.status} stdout=${versionCheck.stdout} stderr=${versionCheck.stderr}`
      )
    }
    const preflight = spawnSync(conidiadBinPath, ['--conidiad-native-preflight'], {
      cwd: isolatedCwd,
      encoding: 'utf8'
    })
    if (preflight.status !== 0 || !preflight.stdout.includes('"status":"ok"')) {
      throw new Error(`Native preflight failed: ${preflight.stdout} ${preflight.stderr}`)
    }
    const loadCheck = spawnSync(conidiadBinPath, ['--conidiad-smoke-load-check'], {
      cwd: isolatedCwd,
      encoding: 'utf8'
    })
    if (loadCheck.status !== 0) {
      throw new Error(`Smoke load check failed: ${loadCheck.stdout} ${loadCheck.stderr}`)
    }
    const userDataDir = join(isolatedCwd, 'user-data')
    mkdirSync(userDataDir, { recursive: true })
    await new Promise((resolveSmoke, rejectSmoke) => {
      const child = spawn(conidiadBinPath, ['--port', '0', '--json', '--no-pairing'], {
        cwd: isolatedCwd,
        env: { ...process.env, CONIDIA_USER_DATA: userDataDir },
        stdio: ['ignore', 'pipe', 'pipe']
      })
      let stdout = ''
      let stderr = ''
      let settled = false
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          child.kill('SIGKILL')
          rejectSmoke(
            new Error(`conidiad serve readiness timed out.\nstdout: ${stdout}\nstderr: ${stderr}`)
          )
        }
      }, 15_000)
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8')
        if (!settled && stdout.includes('"conidia_server_ready"')) {
          settled = true
          clearTimeout(timer)
          const readyLine = stdout.split('\n').find((line) => line.includes('"conidia_server_ready"'))
          const ready = readyLine ? JSON.parse(readyLine) : null
          if (ready?.health?.terminalDaemon?.state !== 'live') {
            child.kill('SIGKILL')
            rejectSmoke(new Error(`Expected live terminalDaemon in readiness JSON: ${readyLine}`))
            return
          }
          if (ready?.health?.buildHash !== expectedBuildHash) {
            child.kill('SIGKILL')
            rejectSmoke(
              new Error(
                `Readiness buildHash mismatch: got ${String(ready?.health?.buildHash)}, expected ${expectedBuildHash}`
              )
            )
            return
          }
          if (stderr.includes('entry not found') || stderr.includes('journal-database-open')) {
            child.kill('SIGKILL')
            rejectSmoke(new Error(`Unexpected startup error during Bun conidiad boot:\n${stderr}`))
            return
          }
          child.kill('SIGTERM')
          child.once('exit', () => resolveSmoke())
        }
      })
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString('utf8')
      })
      child.once('exit', (code) => {
        if (!settled) {
          settled = true
          clearTimeout(timer)
          rejectSmoke(
            new Error(
              `conidiad serve exited early (code=${code}).\nstdout: ${stdout}\nstderr: ${stderr}`
            )
          )
        }
      })
    })
    console.log(
      '[build-conidiad-bun] Smoke test PASSED (preflight + load-check + live `conidiad serve`).'
    )
  } finally {
    rmSync(isolatedCwd, { recursive: true, force: true })
  }
}
