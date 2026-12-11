const {
  chmodSync,
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} = require('node:fs')
const { execFileSync } = require('node:child_process')
const { join, resolve } = require('node:path')
const {
  MACOS_FOLDER_USAGE_DESCRIPTIONS,
  applyMacHelperFolderUsageDescriptions
} = require('./scripts/desktop-distribution/macos/macos-folder-usage-descriptions.cjs')
const {
  giveMacExecutableUniqueUuid
} = require('./scripts/desktop-distribution/macos/macos-executable-uuid.cjs')
const electronBuilderNativeRebuild = require('./scripts/desktop-distribution/runtime-verification/electron-builder-native-rebuild.cjs')
const {
  assertPackagedDaemonEntryExists,
  verifyPackagedDaemonEntryBoots,
  verifyPackagedMacTerminalHostBoots
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-daemon-entry.cjs')
const {
  verifyPackagedMainChunks
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-main-chunks.cjs')
const {
  buildMacTerminalHost,
  macTerminalHostSignIgnore,
  verifyMacTerminalHost
} = require('./scripts/macos/terminal-host-bundle/macos-terminal-host-bundle.cjs')
const {
  assertPackagedNativeVariantsInstalled,
  assertProcessHostOutputBuilt,
  createPackagedRuntimeNodeModuleResources,
  normalizeElectronArchitecture,
  prunePackagedRuntimeNodeModules,
  prunePackagedUnusedSharedFiles,
  readPackage,
  verifyPackagedMainRuntimeDeps
} = require('./packaged-runtime-node-modules.cjs')
const { minifyPackagedRuntimeNodeModules } = require('./minify-packaged-runtime-node-modules.cjs')
const { copyPackagedTranscribeCpp } = require('./packaged-transcribe-cpp.cjs')
const {
  assertNoWindowsExecutablesInRuntimeNodeModules
} = require('./packaged-windows-only-runtime-files.cjs')
const {
  verifyLinuxGlibcFloor
} = require('./scripts/native-build/linux/verify-linux-glibc-floor.cjs')
const {
  verifyPackagedWindowsAgentHook
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-windows-agent-hook.cjs')
const {
  ensureBundledWaylandClipboard,
  finalizePackagedWaylandClipboard
} = require('./wayland-clipboard-resources.cjs')
const {
  ensureBundledProviderExec,
  finalizePackagedProviderExec
} = require('./provider-exec-resources.cjs')
const {
  writeMacBuildCompatibility
} = require('./scripts/desktop-distribution/macos/mac-build-compatibility.cjs')
const {
  createUpdateManifestReleaseInfo
} = require('./scripts/release/publication/update-manifest-release-info.cjs')
const {
  MOBILE_WEB_BUNDLE_DIR,
  assertMobileWebBundleBuilt
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-mobile-web-bundle.cjs')
const {
  verifyPackagedPluginResources,
  verifyPackagedPluginTypings
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-plugin-resources.cjs')
const {
  assertPackagedServeSelectionEntry,
  assertPackagedWebClient
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-serve-payload.cjs')
const {
  assertBundledRipgrepInstalled,
  bundledRipgrepExtraResources,
  bundledRipgrepMacSignIgnore,
  finalizePackagedRipgrep
} = require('./bundled-ripgrep-resources.cjs')
const {
  verifyPackagedWindowsNodePty
} = require('./scripts/desktop-distribution/runtime-verification/verify-packaged-node-pty-job-ownership.cjs')
const {
  assertConidiadTemplateBuilt,
  finalizePackagedConidiadTemplate,
  conidiadTemplateExtraResource,
  conidiadTemplateNodeModulesExtraResource,
  conidiadTemplateMacEntitlements,
  conidiadTemplateMacSignIgnore
} = require('./scripts/conidiad-distribution/template/packaged-conidiad-template.cjs')
const {
  verifySkillsCliRuntime
} = require('./scripts/runtime-verification/skills-cli/verify-skills-cli-runtime.cjs')
const { assertNotDarkBuild } = require('./dark-build-switches.cjs')
const {
  applyWindowsInstallerArchiveFilter,
  getWindowsInstallerArtifactName
} = require('./windows-package-architecture.cjs')

applyWindowsInstallerArchiveFilter()
const {
  verifyStaticAppImagePackage
} = require('./scripts/desktop-distribution/appimage/static-appimage-package-contract.cjs')
const {
  appImageNodeRuntimeFpmArgs,
  placeAppImageNodeRuntime,
  verifyAppImageNodeRuntimeServesPty
} = require('./scripts/desktop-distribution/linux/appimage-node-runtime.cjs')
const {
  signWindowsUninstallerViaSignPath
} = require('./scripts/desktop-distribution/windows/windows-uninstaller-signing.cjs')
const {
  buildMacShipItScheduling
} = require('./scripts/desktop-distribution/macos/macos-shipit-scheduling.cjs')
const {
  packageWindowsWerHelper
} = require('./scripts/desktop-distribution/windows/package-windows-wer-helper.cjs')

const {
  buildMacNativeAddon
} = require('./scripts/desktop-distribution/macos/build-macos-native-addon.cjs')
const {
  thinMacFatResourceBinaries
} = require('./scripts/desktop-distribution/macos/thin-macos-fat-binaries.cjs')

// Dev channels need release bundle ID/signature/notarization so Squirrel.Mac accepts updates and macOS retains app identity.
const isMacHourly = process.env.CONIDIA_MAC_HOURLY === '1'
const isMacAdhoc = process.env.CONIDIA_MAC_ADHOC === '1'
// Keep Windows dev flags separate: mac flags enable hardened runtime/notarization/global signing, which would demand an unavailable Windows cert.
const isWinHourly = process.env.CONIDIA_WIN_HOURLY === '1'
const isWinAdhoc = process.env.CONIDIA_WIN_ADHOC === '1'
const isWinDevChannel = isWinHourly || isWinAdhoc
const isMacRelease = process.env.CONIDIA_MAC_RELEASE === '1' || isMacHourly || isMacAdhoc
const isLinuxArm64Release = process.env.CONIDIA_LINUX_ARM64_RELEASE === '1'
const localBuildVersion =
  isMacRelease || isWinDevChannel ? undefined : process.env.CONIDIA_LOCAL_BUILD_VERSION
const isHourlyChannel = isMacHourly || isWinHourly
const isAdhocChannel = isMacAdhoc || isWinAdhoc
const devChannelBuildVersion = isHourlyChannel
  ? process.env.CONIDIA_HOURLY_BUILD_VERSION
  : isAdhocChannel
    ? process.env.CONIDIA_ADHOC_BUILD_VERSION
    : undefined
const appId = 'com.iatech.conidia'
// Freshness checks need immutable build identity, not skill bytes or runtime network access.
const skillFreshnessResources = {
  from: 'resources/skills',
  to: 'skills'
}
// The bundled agent-browser binary finds its version-matched catalog via the nearest skills/ above it (Resources/).
const agentBrowserSkillResources = [
  { from: 'node_modules/agent-browser/skills/agent-browser', to: 'skills/agent-browser' },
  { from: 'node_modules/agent-browser/skill-data', to: 'skill-data' }
]
// Native agents load plugins by path and cannot read inside app.asar.
const nativeChatVisualsResource = {
  from: 'resources/native-chat-visuals',
  to: 'native-chat-visuals'
}
// SSH deploy resolves process.resourcesPath/relay; extraResources keeps bundles on real disk.
const relayExtraResource = {
  from: 'out/relay',
  to: 'relay'
}
// Bootstrap verifies/publishes immutable plugin bytes from ordinary directories.
const bundledPluginResources = {
  from: 'resources/plugins/launch',
  to: 'plugins/launch'
}
// electron-builder always drops `*.d.ts` from app files, so `conidia plugin types` reads these copies.
const pluginAuthorTypingsResources = {
  from: 'resources/plugins',
  to: 'plugins',
  filter: ['declarative/*.d.ts', 'types/*.d.ts']
}
// Packaged main/CLI/SSH/speech paths lack pnpm links; copy runtime closure so bare requires cannot fall through to checkout dependencies.
// Ship only the 166KB emoji dataset used by worktree naming, not all 49MB of emojibase-data.
const emojiShortcodeDatasetResource = {
  from: 'node_modules/emojibase-data/en/shortcodes/emojibase.json',
  to: 'node_modules/emojibase-data/en/shortcodes/emojibase.json'
}
// The native dependency rebuild runs after beforePack and replaces node-pty/build.
const journalFileLockBuildDir = 'native/journal-file-lock/.build'
const conidiaSidecarBuildDir = 'native/conidia-sidecar/.build'
const conidiaTerminalHostBuildDir = 'native/conidia-terminal-host/.build'
function createPlatformRustHelperResources(platform) {
  const exe = platform === 'win32' ? '.exe' : ''
  return [
    {
      from: `${conidiaSidecarBuildDir}/${platform}-\${arch}`,
      to: 'bin',
      filter: [`conidia-sidecar${exe}`]
    },
    {
      from: `${conidiaTerminalHostBuildDir}/${platform}-\${arch}`,
      to: 'bin',
      filter: [`conidia-terminal-host${exe}`]
    }
  ]
}

const commonExtraResources = [
  {
    from: `${journalFileLockBuildDir}/\${arch}`,
    to: 'bin',
    filter: ['journal-file-lock', 'journal-file-lock.exe']
  },
  relayExtraResource,
  conidiadTemplateExtraResource,
  conidiadTemplateNodeModulesExtraResource,
  ...bundledRipgrepExtraResources,
  bundledPluginResources,
  pluginAuthorTypingsResources,
  skillFreshnessResources,
  ...agentBrowserSkillResources,
  nativeChatVisualsResource,
  emojiShortcodeDatasetResource
]
// electron-builder replaces these defaults when `depends` is configured; retain
// Electron's loader requirements alongside Conidia's headless-host dependencies.
const debElectronRuntimeDependencies = [
  'libgtk-3-0',
  'libnotify4',
  'dbus-bin | dbus',
  'libglib2.0-bin',
  'libnss3',
  'libxss1',
  'libxtst6',
  'xdg-utils',
  'libatspi2.0-0',
  'libuuid1',
  'libsecret-1-0',
  // Electron links these but electron-builder's defaults omit them; t64 is Ubuntu 24.04+/Debian 13.
  'libasound2t64 | libasound2',
  'libgbm1'
]
const rpmElectronRuntimeDependencies = [
  'gtk3',
  'libnotify',
  '/usr/bin/dbus-send',
  'nss',
  'libXScrnSaver',
  '(libXtst or libXtst6)',
  'xdg-utils',
  'at-spi2-core',
  '(libuuid or libuuid1)',
  'libsecret',
  // Electron links these but electron-builder's RPM defaults omit them.
  'alsa-lib',
  '(mesa-libgbm or libgbm1)'
]

// Mirror OS document extensions: CJS packager cannot import TS; keep startup/os-opened-documents.ts and NSIS hooks aligned.
const MARKDOWN_FILE_EXTENSIONS = ['md', 'markdown', 'mdx']
const TABULAR_FILE_EXTENSIONS = ['csv', 'tsv']

// Config loads without unused Windows addons; beforePack enforces target natives. Only @vscode/windows-process-tree has os:win32; workspace links prove no binary exists.
const windowsRuntimeResources = existsSync(
  join(__dirname, '..', 'node_modules', '@vscode', 'windows-process-tree', 'package.json')
)
  ? createPackagedRuntimeNodeModuleResources('win32')
  : []

// Shared with the terminal host helper so its purpose strings cannot drift from the app's.
const macUsageDescriptions = {
  NSAppleEventsUsageDescription:
    'Conidia allows terminal-launched developer tools to automate local apps when you request it.',
  NSBluetoothAlwaysUsageDescription:
    'Conidia allows terminal-launched developer tools to access Bluetooth devices when you request it.',
  NSBluetoothPeripheralUsageDescription:
    'Conidia allows terminal-launched developer tools to access Bluetooth devices when you request it.',
  NSCalendarsUsageDescription:
    'Conidia allows terminal-launched developer tools to access your calendars when you request it.',
  NSCalendarsFullAccessUsageDescription:
    'Conidia allows terminal-launched developer tools to access your calendars when you request it.',
  NSCameraUsageDescription: "Application requests access to the device's camera.",
  NSContactsUsageDescription:
    'Conidia allows terminal-launched developer tools to access your contacts when you request it.',
  NSLocationUsageDescription:
    'Conidia allows terminal-launched developer tools to access location when you request it.',
  NSLocalNetworkUsageDescription:
    'Conidia allows terminal-launched developer tools to discover and connect to local development servers when you request it.',
  NSMicrophoneUsageDescription: "Application requests access to the device's microphone.",
  NSRemindersUsageDescription:
    'Conidia allows terminal-launched developer tools to access your reminders when you request it.',
  NSRemindersFullAccessUsageDescription:
    'Conidia allows terminal-launched developer tools to access your reminders when you request it.',
  NSAudioCaptureUsageDescription:
    'Conidia allows terminal-launched developer tools to capture desktop audio when you request it.',
  NSBonjourServices: ['_http._tcp', '_https._tcp'],
  ...MACOS_FOLDER_USAGE_DESCRIPTIONS
}
// Developer ID team that signs every release-channel mac build.
const CONIDIA_MAC_TEAM_ID = '6CX3WHS9HZ'

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId,
  productName: 'Conidia',
  protocols: [{ name: 'Conidia', schemes: ['conidia'] }],
  releaseInfo: createUpdateManifestReleaseInfo(),
  toolsets: { appimage: '1.0.3' },
  ...(devChannelBuildVersion
    ? { extraMetadata: { version: devChannelBuildVersion } }
    : localBuildVersion
      ? { extraMetadata: { version: localBuildVersion } }
      : {}),
  directories: {
    buildResources: 'resources/build',
    // Lets a fresh package build next to a copy that is still running.
    ...(process.env.CONIDIA_BUILD_OUTPUT ? { output: process.env.CONIDIA_BUILD_OUTPUT } : {})
  },
  files: [
    '!**/.vscode/*',
    // Repo inputs already bundled/copied through extraResources would bloat app.asar.
    '!src{,/**/*}',
    '!out/conidiad{,/**/*}',
    // Never in app.asar: the template ships via conidiadTemplateExtraResource; prebuilds are build inputs.
    '!out/conidiad-*{,/**/*}',
    '!out/.conidiad-*{,/**/*}',
    // Why: the pinned Node a local conidiad build references (~120 MB) and its download cache.
    '!out/runtimes{,/**/*}',
    '!out/node-runtime-cache{,/**/*}',
    '!config{,/**/*}',
    // Cloud services deploy separately; their sources are not desktop runtime resources.
    '!cloud{,/**/*}',
    // Release archives and other build staging are not runtime resources.
    '!.build{,/**/*}',
    // Worktree-local build, typecheck, test, and lint caches are development inputs.
    '!.cache{,/**/*}',
    '!.tmp{,/**/*}',
    '!.anti-slop-plugin{,/**/*}',
    '!.mcp.json',
    '!docs{,/**/*}',
    '!mobile{,/**/*}',
    '!native{,/**/*}',
    '!skills{,/**/*}',
    // Authoring guides/stubs compile into runtime artifacts; source trees only duplicate content.
    '!skill-guides{,/**/*}',
    '!skill-stubs{,/**/*}',
    '!tests{,/**/*}',
    // Examples have no runtime consumer and include adversarial hostile-panel; ship only resources/plugins/launch.
    '!examples{,/**/*}',
    // Exclude gitignored local screenshot evidence defensively so packaging cannot pick up stray captures.
    '!pr-evidence{,/**/*}',
    // Local build logs and rollback copies are never application resources.
    '!notes{,/**/*}',
    // Local tooling directories are not runtime inputs and may contain symlink loops.
    '!{.claude,.grok,.agents,.codex}{,/**/*}',
    '!Casks{,/**/*}',
    '!{AGENTS.md,CLAUDE.md,DEVELOPING.md,bundle-size-progress.md,ORCHESTRATION_IMPLEMENTATION_CHECKLIST.md,ORCHESTRATION_STRUCTURED_OUTPUT_DESIGN.md}',
    '!out/**/*.test.js',
    // Why: main builds with sourcemap:'hidden' so release CI can publish maps
    // for decoding minified crash traces. The app never loads them (no
    // sourceMappingURL is emitted), and packing them would add ~34MB to app.asar.
    '!out/**/*.map',
    // Why: Vite's manifest is only used to project the paired web client.
    '!out/renderer/.vite{,/**/*}',
    // The installed browser serves its allowlisted assets from the unpacked renderer.
    '!out/web{,/**/*}',
    // Local dev Electron.app caches (~270MB/branch) and dev-only native/fixture outputs must not enter packaged builds.
    '!out/electron-dev{,/**/*}',
    '!out/native{,/**/*}',
    '!out/packages{,/**/*}',
    // The e2e harness's unsigned socket owner helper must never ship.
    '!out/e2e-native{,/**/*}',
    // extraResources already ships relay; duplicating it in asar added 14MB and let script-heuristic quarantine gut the whole archive.
    '!out/relay{,/**/*}',
    '!electron.vite.config.{js,ts,mjs,cjs}',
    '!{.oxlintrc.json,.oxfmtrc.json,components.json,opencode.json,conidia.yaml,pnpm-workspace.yaml,vite.web.config.ts}',
    '!{.eslintcache,eslint.config.mjs,.prettierignore,.prettierrc.yaml,CHANGELOG.md,README.md}',
    '!{.env,.env.*,.npmrc,pnpm-lock.yaml}',
    '!tsconfig.json',
    '!resources/skills/**',
    '!resources/native-chat-visuals/**',
    // extraResources already ships plugin bytes; exclude source duplicates.
    '!resources/plugins/launch/**',
    // extraResources/afterPack copy pruned runtime deps to resources/node_modules; exclude node_modules from app.asar so CI does not duplicate unpruned deps.
    '!node_modules{,/**/*}',
    // CLI shim belongs beside resources/bin/conidia.exe; unpacking source creates a second .cmd without its executable.
    '!resources/win32{,/**/*}',
    // Platform CLI launchers/scripts and ripgrep licenses ship via extraResources, not app.asar.
    '!resources/darwin{,/**/*}',
    '!resources/linux{,/**/*}',
    '!resources/licenses/ripgrep{,/**/*}',
    // Renderer-only assets bundled into out/renderer/assets by Vite (?url) and icon source scripts.
    '!resources/{gremlin,opencode,claude}.webp',
    '!resources/ghostty.svg',
    '!resources/openclaude-logo.png',
    '!resources/icon-source{,/**/*}'
  ],
  // Node-mode CLI/daemon/foreign SQLite reader/serve entries cannot read asar; unpack their shared/main dependencies too.
  // Keep out/package.json’s CommonJS boundary and remote CLI WebSocket/E2EE deps. Electron-only workers may stay packed.
  // Renderer/mobile-web assets need real paths: swept temporary asar extracts are not recreated.
  asarUnpack: [
    'out/package.json',
    'out/cli/**',
    'out/shared/**',
    'out/main/worker-threads/{worker-thread-entry-path,worker-thread-spawn,worker-send-ledger}.js',
    'out/main/agent-hooks/**',
    'out/main/antigravity/**',
    'out/main/claude/**',
    'out/main/codex/**',
    // The CLI loads the socket-dir check; tsc-emitted output also needs its mode constants beside it.
    'out/main/daemon/endpoint/publication/daemon-{socket-endpoint-path,private-file-modes}.js',
    'out/main/copilot/**',
    'out/main/cursor/**',
    'out/main/droid/**',
    'out/main/gitlab/projects/project-ref-parser.js',
    'out/main/grok/**',
    'out/main/hermes/**',
    'out/main/filesystem/asar-transparent-fs.js',
    'out/main/filesystem/macos-tree-clone.js',
    'out/main/conidia-profiles/profile-index-store.js',
    'out/main/persistence/profile-state/**',
    'out/main/plugins/artifacts/plugin-artifact-validation.js',
    'out/main/plugins/artifacts/plugin-content-hash.js',
    'out/main/plugins/artifacts/plugin-host-call-validation.js',
    'out/main/plugins/catalog/plugin-catalog-release-entry.js',
    'out/main/environment-doctor/environment-doctor.js',
    'out/main/environment-doctor/environment-doctor-host.js',
    // `conidia plugin test` and `conidia plugin check` load the runtime, kit and hooks in Node.
    'resources/plugins/declarative/*.mjs',
    'out/main/skills/bundled-skill-install/bundled-skill-local-host.js',
    'out/main/skills/bundled-skill-install/bundled-skill-installation.js',
    'out/main/startup/network-compatibility/http1-compatibility-marker.js',
    // `conidia agent hooks` gives main hook code an app environment in the CLI process.
    'out/main/backend/node-service-environment.js',
    'out/main/mcp-servers/agent-files/mcp-connect-bridge.js',
    'out/main/daemon-entry.js',
    'out/main/daemon-relay-entry.js',
    'out/main/session-scanner-service-entry.js',
    'out/main/wsl-transcript-fs-process-entry.js',
    'out/main/foreign-sqlite-reader-entry.js',
    'out/main/agent-identity-worker-entry.js',
    'out/main/orchestration-reader-entry.js',
    'out/main/session-search-worker-entry.js',
    'out/main/journal-sql-worker-entry.js',
    'out/main/journal-sql-reader-entry.js',
    'out/main/plugin-host-entry.js',
    'out/main/browser-extension-native-host-supervisor-entry.js',
    'out/main/computer-sidecar.js',
    'out/main/parcel-watcher-process-entry.js',
    'out/main/conidiad/conidiad-local-serve-selection-entry.js',
    'out/main/conidiad/instance-lock/conidiad-stale-lock-reclaim.js',
    'out/main/conidiad/profile-state/conidiad-host-identity-reset.js',
    'out/main/managed-server/conidiad-serve-update-runtime.js',
    // Unpack plain-Node/CLI/daemon shared chunks and non-JS ?asset&asarUnpack assets; desktop main JS chunks stay inside app.asar.
    'out/main/chunks/node-*.js',
    'out/main/chunks/!(*.js)',
    'out/renderer/**',
    'out/mobile-web/**',
    'resources/**'
  ],
  artifactBuildCompleted: ({ file, arch }) => {
    if (file.endsWith('.AppImage')) {
      verifyStaticAppImagePackage(file, arch)
    }
  },
  // electron-builder calls this with the context alone. The second parameter is the bundle root,
  // so a test can point the guard at a scratch bundle instead of needing the repo's out/ built.
  beforePack: (
    context,
    mobileWebBundleDir = MOBILE_WEB_BUNDLE_DIR,
    ensureWaylandClipboard = ensureBundledWaylandClipboard,
    conidiadTemplateDir = join(__dirname, '..', conidiadTemplateExtraResource.from),
    ensureProviderExec = ensureBundledProviderExec
  ) => {
    // The template is the server every SSH host gets, so a dark test template must never ship.
    assertNotDarkBuild([
      join(__dirname, '..', 'out', 'main'),
      mobileWebBundleDir,
      conidiadTemplateDir
    ])
    assertPackagedNativeVariantsInstalled(context.electronPlatformName, context.arch)
    assertBundledRipgrepInstalled()
    assertProcessHostOutputBuilt()
    assertConidiadTemplateBuilt()
    assertMobileWebBundleBuilt(mobileWebBundleDir)
    if (context.electronPlatformName === 'linux') {
      ensureWaylandClipboard(context.arch)
    }
    if (context.electronPlatformName !== 'win32') {
      ensureProviderExec(context.electronPlatformName, context.arch)
    }
    return Promise.all([
      import('./scripts/native-build/build-journal-file-lock.mjs').then(
        ({ buildJournalFileLock }) => {
          const lockName =
            context.electronPlatformName === 'win32' ? 'journal-file-lock.exe' : 'journal-file-lock'
          const arch = normalizeElectronArchitecture(context.arch)
          buildJournalFileLock(
            join(__dirname, '..', journalFileLockBuildDir, arch, lockName),
            arch,
            {
              glibcFloor: context.electronPlatformName === 'linux' ? 'desktop' : false
            }
          )
        }
      ),
      import('./scripts/native-build/build-conidia-sidecar.mjs').then(({ buildConidiaSidecar }) => {
        const sidecarName =
          context.electronPlatformName === 'win32' ? 'conidia-sidecar.exe' : 'conidia-sidecar'
        const arch = normalizeElectronArchitecture(context.arch)
        buildConidiaSidecar(
          join(
            __dirname,
            '..',
            conidiaSidecarBuildDir,
            `${context.electronPlatformName}-${arch}`,
            sidecarName
          ),
          arch,
          {
            platform: context.electronPlatformName,
            optional: true
          }
        )
      }),
      import('./scripts/native-build/build-conidia-terminal-host.mjs').then(
        ({ buildConidiaTerminalHost }) => {
          const binName =
            context.electronPlatformName === 'win32'
              ? 'conidia-terminal-host.exe'
              : 'conidia-terminal-host'
          const arch = normalizeElectronArchitecture(context.arch)
          buildConidiaTerminalHost(
            join(
              __dirname,
              '..',
              conidiaTerminalHostBuildDir,
              `${context.electronPlatformName}-${arch}`,
              binName
            ),
            arch,
            {
              platform: context.electronPlatformName,
              optional: true
            }
          )
        }
      )
    ])
  },
  afterPack: async (context) => {
    if (context.electronPlatformName === 'win32') {
      packageWindowsWerHelper(context.appOutDir, context.packager.appInfo.productFilename)
    }
    const resourcesDir =
      context.electronPlatformName === 'darwin'
        ? join(
            context.appOutDir,
            `${context.packager.appInfo.productFilename}.app`,
            'Contents',
            'Resources'
          )
        : join(context.appOutDir, 'resources')
    if (!existsSync(resourcesDir)) {
      throw new Error(`Missing packaged resources directory: ${resourcesDir}`)
    }
    // FpmTarget replaces this with deb/rpm while building those artifacts from the shared app tree.
    if (context.electronPlatformName === 'linux') {
      writeFileSync(join(resourcesDir, 'package-type'), 'AppImage')
    }
    if (context.electronPlatformName === 'darwin') {
      applyMacHelperFolderUsageDescriptions(
        join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`),
        context.packager.appInfo.productFilename
      )
      // Before signing, so the signature seals the rewritten executable.
      giveMacExecutableUniqueUuid(
        join(
          context.appOutDir,
          `${context.packager.appInfo.productFilename}.app`,
          'Contents',
          'MacOS',
          context.packager.appInfo.productFilename
        ),
        context.packager.appInfo.id
      )
      const architecture = macSliceArch(context.arch, 'local-build compatibility')
      const schedulingAddon = buildMacShipItScheduling(resourcesDir, architecture)
      await signMacStandaloneHelper(schedulingAddon, 'ShipIt scheduling', context.packager)
      const menuDeadKeyAddon = buildMacNativeAddon(
        resourcesDir,
        architecture,
        'macos-menu-dead-key',
        'conidia_menu_dead_key.node'
      )
      await signMacStandaloneHelper(menuDeadKeyAddon, 'Menu dead-key guard', context.packager)
      const version = context.packager.appInfo.version
      let commit = process.env.CONIDIA_BUILD_COMMIT || process.env.GITHUB_SHA || 'unknown'
      if (commit === 'unknown') {
        try {
          commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
            encoding: 'utf8'
          }).trim()
        } catch {
          // Source archives can still produce a signed build with an explicit version.
        }
      }
      writeMacBuildCompatibility(resourcesDir, { version, commit, architecture })
    }
    stampPackagedCliVersion(resourcesDir, context.packager.appInfo.version)
    // Before the prune, which drops the copied packages' type declarations too.
    copyPackagedTranscribeCpp(
      readPackage,
      resourcesDir,
      context.electronPlatformName,
      normalizeElectronArchitecture(context.arch)
    )
    prunePackagedRuntimeNodeModules(resourcesDir, context.electronPlatformName, context.arch)
    minifyPackagedRuntimeNodeModules(resourcesDir)
    prunePackagedUnusedSharedFiles(resourcesDir)
    // Platform-specific app icons: macOS uses -mac variants; Windows/Linux use the standard tile.
    if (context.electronPlatformName === 'darwin') {
      rmSync(join(resourcesDir, 'app.asar.unpacked', 'resources', 'app-icons/conidia-mint.png'), {
        force: true
      })
    } else {
      for (const macIcon of ['app-icons/conidia-mint-mac.png', 'icon-dev-mac.png']) {
        rmSync(join(resourcesDir, 'app.asar.unpacked', 'resources', macIcon), { force: true })
      }
    }
    assertNoWindowsExecutablesInRuntimeNodeModules(resourcesDir, context.electronPlatformName)
    // Gate native glibc floor after pruning foreign CPU variants; GLIBC_2.34 once broke Ubuntu 20.04 startup.
    let appImageNodeRuntime = null
    if (context.electronPlatformName === 'linux') {
      const targetArch = { 1: 'x64', 3: 'arm64' }[context.arch]
      // Before the floor gate, so the bundled Node is held to the same glibc floor.
      appImageNodeRuntime = await placeAppImageNodeRuntime(resourcesDir, targetArch)
      // Why the arch is passed: symbol-version checks pass happily on a wrong-architecture binary,
      // so a cross-built slice could ship the host's pty.node and only fail at runtime.
      finalizePackagedWaylandClipboard(resourcesDir)
      finalizePackagedProviderExec(resourcesDir, 'linux')
      verifyLinuxGlibcFloor(context.appOutDir, { targetArch })
    }
    verifyPackagedMainRuntimeDeps(resourcesDir)
    verifyPackagedMainChunks(resourcesDir)
    // Smoke only host-runnable slices: daemon JS loads target-arch node-pty. Arch enum ia32=0, x64=1, armv7l=2, arm64=3, universal=4.
    const archEnumByNodeArch = { ia32: 0, x64: 1, armv7l: 2, arm64: 3 }
    const hostArchEnum = archEnumByNodeArch[process.arch]
    const canExecuteTargetArch = context.arch === hostArchEnum || context.arch === 4
    if (context.electronPlatformName === 'win32') {
      verifyPackagedWindowsNodePty(resourcesDir, context.arch, { canExecuteTargetArch })
      verifyPackagedWindowsAgentHook(resourcesDir, context.arch)
    }
    verifySkillsCliRuntime(join(resourcesDir, 'app.asar.unpacked', 'out'), resourcesDir, {
      executeCommands: canExecuteTargetArch
    })
    if (!canExecuteTargetArch) {
      console.log(
        `[verify-skills-cli-runtime] skipped command probes on cross-arch slice (target ${context.arch}, host ${process.arch})`
      )
    }
    if (canExecuteTargetArch) {
      verifyPackagedDaemonEntryBoots(resourcesDir)
      if (appImageNodeRuntime) {
        await verifyAppImageNodeRuntimeServesPty(resourcesDir, appImageNodeRuntime)
      }
    } else {
      // Cross-arch smoke cannot run, but missing unpacked entry is always a packaging error.
      assertPackagedDaemonEntryExists(resourcesDir)
      console.log(
        `[verify-packaged-daemon-entry] skipped boot on cross-arch slice (target ${context.arch}, host ${process.arch})`
      )
    }
    // Validate real electron-builder output so broken extraResources mappings fail before shipping.
    verifyPackagedPluginResources(resourcesDir)
    verifyPackagedPluginTypings(resourcesDir)
    assertPackagedWebClient(resourcesDir)
    assertPackagedServeSelectionEntry(resourcesDir)
    finalizePackagedRipgrep(resourcesDir)
    const agentBrowserDrivers = readdirSync(resourcesDir).filter((filename) =>
      filename.startsWith('agent-browser-')
    )
    // Each driver now comes from its own optional package, which a host-only install skips.
    if (agentBrowserDrivers.length === 0) {
      throw new Error(
        `No agent-browser driver in ${resourcesDir}; install with --cpu/--os for the target`
      )
    }
    for (const filename of agentBrowserDrivers) {
      // Upstream executable bits vary (notably darwin-x64); restore them so packaged execFile works.
      chmodSync(join(resourcesDir, filename), 0o755)
      // The conidiad template hashes this exact file next, so app signing must not rewrite it later.
      if (context.electronPlatformName === 'darwin') {
        await signMacStandaloneHelper(
          join(resourcesDir, filename),
          filename,
          context.packager,
          resolve(__dirname, '../resources/build/entitlements.mac.plist')
        )
      }
    }
    const { signedDarwinRipgrep } = await finalizePackagedConidiadTemplate(resourcesDir, {
      platform: context.electronPlatformName,
      signMacBinary: (path) =>
        signMacStandaloneHelper(
          path,
          'conidiad template binary',
          context.packager,
          conidiadTemplateMacEntitlements(
            path,
            resolve(__dirname, '../resources/build/entitlements.mac.plist')
          )
        )
    })
    // Local builds without an conidiad template still need signed darwin ripgrep (ignored by outer app signIgnore).
    if (context.electronPlatformName === 'darwin' && !signedDarwinRipgrep) {
      for (const rgArch of ['darwin-x64', 'darwin-arm64']) {
        const rgPath = join(resourcesDir, 'ripgrep', rgArch, 'rg')
        if (existsSync(rgPath)) {
          await signMacStandaloneHelper(rgPath, `ripgrep-${rgArch}`, context.packager)
        }
      }
    }
    chmodUnixCliLaunchers(resourcesDir, context.electronPlatformName)
    if (context.electronPlatformName === 'darwin') {
      await signMacStandaloneHelper(
        join(resourcesDir, 'bin', 'journal-file-lock'),
        'journal file lock',
        context.packager
      )
      const conidiaSidecarBin = join(resourcesDir, 'bin', 'conidia-sidecar')
      if (existsSync(conidiaSidecarBin)) {
        await signMacStandaloneHelper(conidiaSidecarBin, 'conidia sidecar', context.packager)
      }
      const conidiaTerminalHostBin = join(resourcesDir, 'bin', 'conidia-terminal-host')
      if (existsSync(conidiaTerminalHostBin)) {
        await signMacStandaloneHelper(
          conidiaTerminalHostBin,
          'conidia terminal host',
          context.packager
        )
      }
      // Strip unreachable foreign CPU slices from host-macOS fat binaries before signing.
      thinMacFatResourceBinaries(resourcesDir, macSliceArch(context.arch, 'macOS binary thinning'))
      await signMacComputerUseHelper(
        join(resourcesDir, 'Conidia Computer Use.app'),
        context.packager
      )
      const menuBarApp = join(resourcesDir, 'Conidia Menu Bar.app')
      if (!existsSync(join(menuBarApp, 'Contents', 'MacOS', 'conidia-menu-bar'))) {
        throw new Error('Missing Conidia Menu Bar helper app')
      }
      await signMacStandaloneHelper(
        join(menuBarApp, 'Contents', 'MacOS', 'conidia-menu-bar'),
        'conidia-menu-bar',
        context.packager
      )
      await signMacStandaloneHelper(menuBarApp, 'Conidia Menu Bar app', context.packager)
      await signMacStandaloneHelper(
        join(resourcesDir, '..', 'MacOS', 'conidia-notification-status'),
        'conidia-notification-status',
        context.packager
      )
      await signMacStandaloneHelper(
        join(resourcesDir, '..', 'MacOS', 'conidia-keyboard-layout'),
        'conidia-keyboard-layout',
        context.packager
      )
      await signMacStandaloneHelper(
        join(resourcesDir, '..', 'MacOS', 'conidia-process-footprint'),
        'conidia-process-footprint',
        context.packager
      )
      await signMacStandaloneHelper(
        join(resourcesDir, '..', 'MacOS', 'conidia-socket-owner'),
        'conidia-socket-owner',
        context.packager
      )
      await signMacStandaloneHelper(
        finalizePackagedProviderExec(resourcesDir, 'darwin'),
        'conidia-provider-exec',
        context.packager
      )
      await packageMacTerminalHost(join(resourcesDir, '..', '..'), context)
    }
    if (context.electronPlatformName === 'linux') {
      // Strip group/world write bits so deb/rpm/AppImage never unpack 0777/0666 runtime binaries or chrome-sandbox.
      stripGroupWorldWritePermissions(context.appOutDir)
    }
  },
  win: {
    executableName: 'Conidia',
    // SignPath signs Windows installers after packaging, so set release publisherName explicitly.
    // Unsigned dev channels omit it or updater signature checks reject dev updates and return to stable.
    // Sign hook signs nothing: it relays transient NSIS uninstaller files to CI SignPath; unset relay env leaves local/dev builds inert.
    signtoolOptions: {
      sign: signWindowsUninstallerViaSignPath,
      ...(isWinDevChannel ? {} : { publisherName: 'SignPath Foundation' })
    },
    ...(isWinDevChannel ? { verifyUpdateCodeSignature: false } : {}),
    extraResources: [
      ...commonExtraResources,
      ...createPlatformRustHelperResources('win32'),
      ...windowsRuntimeResources,
      {
        from: 'resources/win32/bin/conidia.cmd',
        to: 'bin/conidia.cmd'
      },
      {
        from: 'native/windows-cli-launcher/.build/conidia.exe',
        to: 'bin/conidia.exe'
      },
      {
        from: 'native/windows-cli-launcher/.build/conidia-administrator-restart.exe',
        to: 'bin/conidia-administrator-restart.exe'
      },
      // Why resources/bin: SignPath signs every unsigned PE under win-unpacked, and the hook
      // installer copies this signed file into ~/.conidia/agent-hooks.
      {
        from: 'native/windows-agent-hook/.build/conidia-agent-hook.exe',
        to: 'bin/conidia-agent-hook.exe'
      },
      {
        from: 'node_modules/@agent-browser/cli-win32-x64-msvc/bin/agent-browser.exe',
        to: 'agent-browser-win32-x64.exe'
      },
      {
        from: 'native/computer-use-windows/runtime.ps1',
        to: 'computer-use-windows/runtime.ps1'
      }
    ]
  },
  nsis: {
    artifactName: getWindowsInstallerArtifactName(),
    shortcutName: '${productName}',
    uninstallDisplayName: '${productName}',
    createDesktopShortcut: 'always',
    // One NSIS include hosts update-guarded daemon cleanup and additive markdown Open With registration.
    // Avoid fileAssociations: it would steal default .md ownership; see the include’s header.
    include: resolve(__dirname, 'nsis', 'conidia-installer-hooks.nsh')
  },
  mac: {
    // Alternate rank preserves Finder’s default; one entry per extension because app-builder globs the value as a string.
    fileAssociations: [
      ...MARKDOWN_FILE_EXTENSIONS.map((ext) => ({
        ext,
        name: 'Markdown Document',
        description: 'Markdown Document',
        role: 'Editor',
        rank: 'Alternate'
      })),
      ...TABULAR_FILE_EXTENSIONS.map((ext) => ({
        ext,
        name: `${ext.toUpperCase()} Document`,
        description: `${ext.toUpperCase()} Document`,
        role: 'Editor',
        rank: 'Alternate'
      }))
    ],
    // Set for ONNX Runtime, now gone; transcribe-cpp needs 11.0, Electron 12.0. Kept until
    // Kelvin decides. The update-manifest gate reads this from Info.plist.
    minimumSystemVersion: '13.4',
    icon: 'resources/build/icon.icns',
    entitlements: 'resources/build/entitlements.mac.plist',
    entitlementsInherit: 'resources/build/entitlements.mac.plist',
    ...(isMacRelease
      ? { sign: resolve(__dirname, './scripts/desktop-distribution/macos/sign-mac-app.mjs') }
      : {}),
    signIgnore: [
      ...bundledRipgrepMacSignIgnore,
      ...conidiadTemplateMacSignIgnore,
      // afterPack signs it before the conidiad template hashes it.
      '/Contents/Resources/agent-browser-darwin-[^/]+$',
      // afterPack signs this permission-free nested app before sealing the outer bundle.
      '/Contents/Resources/Conidia Menu Bar\\.app(?:/|$)',
      // afterPack signs these with their own entitlements; osx-sign would replace them with entitlementsInherit.
      '/Contents/Resources/Conidia Computer Use\\.app(?:/|$)',
      '/Contents/MacOS/conidia-(notification-status|keyboard-layout|process-footprint|socket-owner|provider-exec)$',
      ...macTerminalHostSignIgnore
    ],
    extendInfo: macUsageDescriptions,
    // Local macOS builds need no release credentials; hardening/notarization stay on explicit release paths.
    hardenedRuntime: isMacRelease,
    // Dev notarization preserves TCC identifier/team identity across cdhash changes; unticketed hourly updates otherwise lose folder grants with EPERM and no prompt.
    notarize: isMacRelease,
    extraResources: [
      ...commonExtraResources,
      ...createPlatformRustHelperResources('darwin'),
      ...createPackagedRuntimeNodeModuleResources('darwin'),
      {
        from: 'resources/darwin/bin/conidia',
        to: 'bin/conidia'
      },
      {
        from: 'node_modules/@agent-browser/cli-darwin-${arch}/bin/agent-browser',
        to: 'agent-browser-darwin-${arch}'
      },
      {
        from: 'native/computer-use-macos/.build/release/Conidia Computer Use.app',
        to: 'Conidia Computer Use.app'
      },
      {
        from: 'native/menu-bar-macos/.build/release/Conidia Menu Bar.app',
        to: 'Conidia Menu Bar.app'
      }
    ],
    // macOS 26 UNUserNotificationCenter aborts helpers launched from Resources; execute from Contents/MacOS.
    extraFiles: [
      {
        from: 'native/notification-status-macos/.build/release/conidia-notification-status',
        to: 'MacOS/conidia-notification-status'
      },
      {
        from: 'native/keyboard-layout-macos/.build/release/conidia-keyboard-layout',
        to: 'MacOS/conidia-keyboard-layout'
      },
      {
        from: 'native/process-footprint-macos/.build/release/conidia-process-footprint',
        to: 'MacOS/conidia-process-footprint'
      },
      {
        from: 'native/socket-owner-macos/.build/release/conidia-socket-owner',
        to: 'MacOS/conidia-socket-owner'
      },
      // Nested executables belong in Contents/MacOS, where afterPack signs them before the app.
      {
        from: 'native/provider-exec/.build/darwin-${arch}/conidia-provider-exec',
        to: 'MacOS/conidia-provider-exec'
      }
    ],
    target: [
      {
        target: 'dmg',
        arch: ['x64', 'arm64']
      },
      {
        target: 'zip',
        arch: ['x64', 'arm64']
      }
    ]
  },
  // Why: release builds should fail if signing is unavailable instead of
  // silently downgrading to ad-hoc artifacts that look shippable in CI logs.
  forceCodeSigning: isMacRelease,
  dmg: {
    artifactName: 'conidia-macos-${arch}.${ext}',
    // LZFSE (macOS 10.11+, app requires 13.4+) is smaller and faster to mount than UDZO.
    format: 'ULFO'
  },
  linux: {
    // shared-mime-info already maps md/markdown: advertise handler only, leaving mimeapps.list defaults intact.
    // Omit mdx because Ubuntu 24.04 maps it to application/x-genesis-32x-rom; claiming it would need a glob override.
    mimeTypes: ['text/markdown', 'text/csv', 'text/tab-separated-values'],
    // Avoid GNOME Conidia’s conidia package and /usr/bin/conidia names.
    executableName: 'conidia-ide',
    // Use icns to generate hicolor sizes; some Linux docks ignore a lone 1024px PNG.
    icon: 'resources/build/icon.icns',
    desktop: {
      entry: {
        // Why: Electron reports WM_CLASS=conidia for the visible Linux window;
        // GNOME docks need an exact match to group it with conidia-ide.desktop.
        StartupWMClass: 'conidia',
        // Why: without GenericName/Keywords, searches like "coding" or "agent" miss Conidia,
        // and the bare name collides with the GNOME screen reader.
        GenericName: 'IDE',
        Keywords: 'IDE;agent;agents;AI;coding;terminal;git;worktree;'
      }
    },
    extraResources: [
      ...commonExtraResources,
      ...createPlatformRustHelperResources('linux'),
      ...createPackagedRuntimeNodeModuleResources('linux'),
      {
        from: 'native/wayland-clipboard/.build/${arch}/conidia-wayland-clipboard',
        to: 'bin/conidia-wayland-clipboard'
      },
      {
        from: 'native/provider-exec/.build/linux-${arch}/conidia-provider-exec',
        to: 'bin/conidia-provider-exec'
      },
      {
        from: 'resources/linux/bin/conidia-ide',
        to: 'bin/conidia-ide'
      },
      {
        from: 'node_modules/@agent-browser/cli-linux-${arch}-gnu/bin/agent-browser',
        to: 'agent-browser-linux-${arch}'
      },
      {
        from: 'native/computer-use-linux/runtime.py',
        to: 'computer-use-linux/runtime.py'
      }
    ],
    // Keep local artifacts aligned with the release pipeline.
    target: ['AppImage', 'deb', 'rpm'],
    maintainer: 'Conidia',
    category: 'Development;IDE'
  },
  appImage: {
    artifactName: isLinuxArm64Release ? 'conidia-linux-arm64.${ext}' : 'conidia-linux.${ext}'
  },
  deb: {
    packageName: 'conidia-ide',
    artifactName: 'conidia-ide_${version}_${arch}.${ext}',
    // Headless Chromium still needs display service; conidia serve starts packaged Xvfb when available (ensure-virtual-display.ts).
    depends: [
      ...debElectronRuntimeDependencies,
      'python3',
      'python3-gi',
      'gir1.2-atspi-2.0',
      'at-spi2-core',
      'xdotool',
      'xclip',
      'xvfb'
    ],
    // Install CLI onto PATH for headless hosts where GUI-triggered CliInstaller can never run.
    afterInstall: 'resources/linux/packaging/after-install.sh',
    afterRemove: 'resources/linux/packaging/after-remove.sh',
    // Why: only an AppImage's files can vanish under a running daemon (see appimage-node-runtime.cjs).
    fpm: appImageNodeRuntimeFpmArgs
  },
  rpm: {
    packageName: 'conidia-ide',
    artifactName: 'conidia-ide-${version}.${arch}.${ext}',
    // Why: see deb depends. RPM distros ship Xvfb as xorg-x11-server-Xvfb (there
    // is no `xvfb` package), so the name differs from the deb here.
    depends: [
      ...rpmElectronRuntimeDependencies,
      'python3',
      'python3-gobject',
      'xdotool',
      'xclip',
      'xorg-x11-server-Xvfb'
    ],
    // Why: same headless CLI-on-PATH registration as deb; rpm runs these via fpm.
    afterInstall: 'resources/linux/packaging/after-install.sh',
    afterRemove: 'resources/linux/packaging/after-remove.sh',
    // Why: only an AppImage's files can vanish under a running daemon (see appimage-node-runtime.cjs).
    // Why: Electron's prebuilt ELFs share build-ids with every app on the same Electron version, so
    // rpmbuild's /usr/lib/.build-id links conflict with those apps' RPMs (e.g. Slack) on install.
    fpm: [...appImageNodeRuntimeFpmArgs, '--rpm-rpmbuild-define=_build_id_links none']
  },
  beforeBuild: electronBuilderNativeRebuild,
  // Dual-arch builds need target node-pty rebuilds or Intel Macs get arm64 binaries and posix_spawnp failure.
  // beforeBuild performs targeted rebuild then returns false to skip optional cpu-features.
  npmRebuild: true
}

// Stamp the effective channel version where node-mode CLI code can read it.
function stampPackagedCliVersion(resourcesDir, version) {
  const packageJsonPath = join(resourcesDir, 'app.asar.unpacked', 'out', 'package.json')
  if (!existsSync(packageJsonPath)) {
    throw new Error(`Missing unpacked CLI package boundary: ${packageJsonPath}`)
  }
  const packageJson = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  writeFileSync(packageJsonPath, `${JSON.stringify({ ...packageJson, version }, null, 2)}\n`)
}

function chmodUnixCliLaunchers(resourcesDir, electronPlatformName) {
  if (electronPlatformName === 'win32') {
    return
  }
  for (const launcherName of ['conidia', 'conidia-ide']) {
    const launcherPath = join(resourcesDir, 'bin', launcherName)
    if (!existsSync(launcherPath)) {
      continue
    }
    // Public shell commands need executable extraResources modes despite source/packager drift.
    chmodSync(launcherPath, 0o755)
  }
}

function stripGroupWorldWritePermissions(rootDir) {
  const stack = [rootDir]
  while (stack.length > 0) {
    const current = stack.pop()
    const stats = lstatSync(current)
    if (stats.isSymbolicLink()) {
      continue
    }
    const mode = stats.mode & 0o7777
    if ((mode & 0o022) !== 0) {
      chmodSync(current, mode & ~0o022)
    }
    if (stats.isDirectory()) {
      for (const entry of readdirSync(current)) {
        stack.push(join(current, entry))
      }
    }
  }
}

async function signMacComputerUseHelper(helperAppPath, packager) {
  if (!existsSync(helperAppPath)) {
    if (isMacRelease) {
      throw new Error(`Missing Conidia Computer Use helper app at ${helperAppPath}`)
    }
    return
  }
  const codeSigningInfo =
    isMacRelease && process.env.CSC_LINK && packager?.codeSigningInfo?.value
      ? await packager.codeSigningInfo.value
      : null
  const identity =
    process.env.CONIDIA_COMPUTER_MACOS_SIGN_IDENTITY ??
    process.env.CSC_NAME ??
    findInstalledMacSigningIdentity(codeSigningInfo?.keychainFile) ??
    (isMacRelease ? null : '-')
  if (!identity) {
    throw new Error('Missing signing identity for Conidia Computer Use helper app')
  }
  // Why: TCC grants attach to this nested app's code identity. Sign it before
  // the outer Conidia.app is sealed so production builds preserve that identity.
  execFileSync('codesign', codesignArgs(identity, helperAppPath), { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--deep', '--strict', helperAppPath], {
    stdio: 'inherit'
  })
}

// electron-builder `Arch` enum: x64=1, arm64=3. A universal (4) slice has no single arch.
function macSliceArch(archEnum, purpose) {
  const arch = { 1: 'x64', 3: 'arm64' }[archEnum]
  if (!arch) {
    throw new Error(`Unsupported ${purpose} architecture: ${archEnum}`)
  }
  return arch
}

// Why after the node_modules prune: the helper copies this slice's node-pty.
async function packageMacTerminalHost(appPath, context) {
  const arch = macSliceArch(context.arch, 'macOS terminal host')
  await buildMacTerminalHost({
    appPath,
    arch,
    iconPath: resolve(__dirname, '../resources/build/icon.icns'),
    entitlementsPath: resolve(__dirname, '../resources/build/entitlements.mac.plist'),
    usageDescriptions: macUsageDescriptions,
    signCode: (path, { entitlements }) =>
      signMacStandaloneHelper(path, 'terminal host', context.packager, entitlements)
  })
  // Only a local build may skip a slice this host cannot run; a shipped slice must serve a PTY.
  await verifyPackagedMacTerminalHostBoots(appPath, {
    arch,
    required: isMacRelease || process.env.CI === 'true'
  })
  await verifyMacTerminalHost({
    appPath,
    arch,
    usageDescriptions: macUsageDescriptions,
    expectedTeamId: isMacRelease ? CONIDIA_MAC_TEAM_ID : null
  })
}

async function signMacStandaloneHelper(helperPath, helperName, packager, entitlements) {
  if (!existsSync(helperPath)) {
    if (isMacRelease) {
      throw new Error(`Missing ${helperName} helper at ${helperPath}`)
    }
    return
  }
  const codeSigningInfo =
    isMacRelease && process.env.CSC_LINK && packager?.codeSigningInfo?.value
      ? await packager.codeSigningInfo.value
      : null
  const identity =
    process.env.CSC_NAME ??
    findInstalledMacSigningIdentity(codeSigningInfo?.keychainFile) ??
    (isMacRelease ? null : '-')
  if (!identity) {
    throw new Error(`Missing signing identity for ${helperName} helper`)
  }
  // Why: nested executables must be signed before the outer app bundle is sealed.
  const args = ['--force', '--sign', identity]
  if (isMacRelease) {
    args.push('--options', 'runtime', '--timestamp')
  }
  if (entitlements) {
    args.push('--entitlements', entitlements)
  }
  args.push(helperPath)
  execFileSync('codesign', args, { stdio: 'inherit' })
  execFileSync('codesign', ['--verify', '--strict', helperPath], { stdio: 'inherit' })
}

function codesignArgs(identity, targetPath) {
  const args = ['--force', '--deep', '--sign', identity]
  if (isMacRelease) {
    args.push(
      '--options',
      'runtime',
      '--timestamp',
      '--entitlements',
      resolve(__dirname, '../resources/build/entitlements.computer-use.mac.plist')
    )
  }
  args.push(targetPath)
  return args
}

function findInstalledMacSigningIdentity(keychainFile) {
  try {
    const output = execFileSync(
      'security',
      ['find-identity', '-v', '-p', 'codesigning', ...(keychainFile ? [keychainFile] : [])],
      {
        encoding: 'utf8'
      }
    )
    const releaseMatch =
      output.match(/"([^"]*Developer ID Application:[^"]+)"/) ??
      output.match(/"([^"]*Apple Distribution:[^"]+)"/)
    if (releaseMatch?.[1]) {
      return releaseMatch[1]
    }
    if (!isMacRelease) {
      return output.match(/"([^"]*Apple Development:[^"]+)"/)?.[1] ?? null
    }
  } catch {}
  return null
}
