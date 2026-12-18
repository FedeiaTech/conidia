import type { GlobalSettings } from '../../shared/settings/global-settings-types'

export const SETTINGS_EXPORT_FORMAT = 'conidia-settings'
export const SETTINGS_EXPORT_VERSION = 1

export type SettingsExportFile = {
  format: typeof SETTINGS_EXPORT_FORMAT
  version: typeof SETTINGS_EXPORT_VERSION
  appVersion: string
  exportedAt: string
  settings: Partial<GlobalSettings>
}

export type SettingsImportResult =
  | { ok: true; settings: Partial<GlobalSettings>; skippedKeys: string[] }
  | { ok: false; error: 'invalid-file' | 'newer-version' }

// Why: these hold credentials, accounts, consent or paths that only make sense on the machine that
// wrote them. They never leave this computer and an imported file can never set them.
const MACHINE_OR_SECRET_KEYS = new Set<string>([
  'workspaceDir',
  'workspaceDirHistory',
  'hostSettingOverrides',
  'activeRuntimeEnvironmentId',
  'floatingTerminalCwd',
  'floatingTerminalTrustedCwds',
  'codexSessionSourceHome',
  'localAccountWslDistro',
  'browserDefaultProfileIdByHostId',
  'browserSshWorkspaceRoutingDisabledTargetIds',
  'browserSshWorkspaceRoutingProbeSkippedTargetIds',
  'defaultRepoSelection',
  'defaultLinearTeamSelection',
  'codexManagedAccounts',
  'activeCodexManagedAccountId',
  'activeCodexManagedAccountIdsByRuntime',
  'claudeManagedAccounts',
  'activeClaudeManagedAccountId',
  'activeClaudeManagedAccountIdsByRuntime',
  'antigravityChatAuth',
  'opencodeSessionCookie',
  'opencodeWorkspaceId',
  'minimaxGroupId',
  'httpProxyUrl',
  'agentDefaultEnv',
  'agentCmdOverrides',
  'nativeChatShellEnvironmentVariables',
  'mobilePairingCustomAddress',
  'mobilePairingCustomAddresses',
  'telemetry',
  'pluginConsents',
  'disabledPlugins',
  'pluginExternalHostGrants',
  'agentHookAdmission',
  'agentHookConsent',
  'agentHookPrompt',
  'prBotAuthorOverrides'
])

// Why: one-shot migration stamps, rollout markers and keybinding seeds are written by the app on
// load; copying them would skip the other install's own migrations. Paths and device ids are local.
const SECRET_OR_STAMP_PATTERN =
  /token|secret|password|cookie|credential|apikey|api_key|Migrated|Defaulted|InSettings$|Seed$|Paths?$|Udid/i

export function isTransferableSettingKey(key: string): boolean {
  return !MACHINE_OR_SECRET_KEYS.has(key) && !SECRET_OR_STAMP_PATTERN.test(key)
}

function pickTransferable(source: Record<string, unknown>): {
  picked: Partial<GlobalSettings>
  skippedKeys: string[]
} {
  const picked: Record<string, unknown> = {}
  const skippedKeys: string[] = []
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined) {
      continue
    }
    if (isTransferableSettingKey(key)) {
      picked[key] = value
    } else {
      skippedKeys.push(key)
    }
  }
  return { picked: picked as Partial<GlobalSettings>, skippedKeys }
}

export function buildSettingsExport(
  settings: GlobalSettings,
  appVersion: string,
  now: Date = new Date()
): SettingsExportFile {
  return {
    format: SETTINGS_EXPORT_FORMAT,
    version: SETTINGS_EXPORT_VERSION,
    appVersion,
    exportedAt: now.toISOString(),
    settings: pickTransferable(settings as unknown as Record<string, unknown>).picked
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseSettingsImport(text: string): SettingsImportResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, error: 'invalid-file' }
  }
  if (
    !isPlainObject(parsed) ||
    parsed.format !== SETTINGS_EXPORT_FORMAT ||
    typeof parsed.version !== 'number' ||
    !isPlainObject(parsed.settings)
  ) {
    return { ok: false, error: 'invalid-file' }
  }
  if (parsed.version > SETTINGS_EXPORT_VERSION) {
    return { ok: false, error: 'newer-version' }
  }
  const { picked, skippedKeys } = pickTransferable(parsed.settings)
  return { ok: true, settings: picked, skippedKeys }
}
