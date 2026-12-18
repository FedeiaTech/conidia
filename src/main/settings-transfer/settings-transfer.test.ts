import { describe, expect, it } from 'vitest'
import type { GlobalSettings } from '../../shared/settings/global-settings-types'
import {
  buildSettingsExport,
  isTransferableSettingKey,
  parseSettingsImport
} from './settings-transfer'

function settings(values: Record<string, unknown>): GlobalSettings {
  return values as unknown as GlobalSettings
}

describe('settings export', () => {
  it('keeps preferences and drops secrets, accounts, paths and migration stamps', () => {
    const file = buildSettingsExport(
      settings({
        theme: 'dark',
        uiLanguage: 'es',
        terminalFontSize: 14,
        workspaceDir: 'C:\\Users\\me\\conidia',
        opencodeSessionCookie: 'secret-cookie',
        claudeManagedAccounts: [{ id: 'a' }],
        httpProxyUrl: 'http://user:pass@proxy',
        agentYoloDefaultsMigrated: true,
        floatingWorkspaceInSettings: true,
        someApiKey: 'k',
        telemetry: { installId: 'x' }
      }),
      '0.2.0',
      new Date('2026-12-17T10:00:00Z')
    )
    expect(file).toEqual({
      format: 'conidia-settings',
      version: 1,
      appVersion: '0.2.0',
      exportedAt: '2026-12-17T10:00:00.000Z',
      settings: { theme: 'dark', uiLanguage: 'es', terminalFontSize: 14 }
    })
  })

  it('round-trips through import', () => {
    const file = buildSettingsExport(settings({ theme: 'light', terminalFontSize: 12 }), '0.2.0')
    expect(parseSettingsImport(JSON.stringify(file))).toEqual({
      ok: true,
      settings: { theme: 'light', terminalFontSize: 12 },
      skippedKeys: []
    })
  })
})

describe('settings import', () => {
  it('ignores secret and machine keys a hand-edited file tries to set', () => {
    const result = parseSettingsImport(
      JSON.stringify({
        format: 'conidia-settings',
        version: 1,
        settings: { theme: 'dark', workspaceDir: 'D:\\x', githubToken: 't', pluginConsents: {} }
      })
    )
    expect(result).toEqual({
      ok: true,
      settings: { theme: 'dark' },
      skippedKeys: ['workspaceDir', 'githubToken', 'pluginConsents']
    })
  })

  it('accepts a file saved with a byte order mark', () => {
    const text = `\uFEFF${JSON.stringify({ format: 'conidia-settings', version: 1, settings: {} })}`
    expect(parseSettingsImport(text)).toEqual({ ok: true, settings: {}, skippedKeys: [] })
  })

  it.each([
    ['not json', 'nope'],
    ['another format', JSON.stringify({ format: 'other', version: 1, settings: {} })],
    [
      'settings not an object',
      JSON.stringify({ format: 'conidia-settings', version: 1, settings: [] })
    ],
    ['missing version', JSON.stringify({ format: 'conidia-settings', settings: {} })]
  ])('rejects %s', (_name, text) => {
    expect(parseSettingsImport(text)).toEqual({ ok: false, error: 'invalid-file' })
  })

  it('rejects a file from a newer format version', () => {
    const text = JSON.stringify({ format: 'conidia-settings', version: 2, settings: {} })
    expect(parseSettingsImport(text)).toEqual({ ok: false, error: 'newer-version' })
  })
})

describe('isTransferableSettingKey', () => {
  it('blocks credential-looking names', () => {
    expect(isTransferableSettingKey('linearApiKey')).toBe(false)
    expect(isTransferableSettingKey('fooPassword')).toBe(false)
    expect(isTransferableSettingKey('terminalFontFamily')).toBe(true)
  })

  it('blocks local paths, device ids, seeds and rollout markers', () => {
    for (const key of [
      'devPluginPaths',
      'androidSdkPath',
      'mobileEmulatorDefaultDeviceUdid',
      'searchKeybindingSeed',
      'pluginSystemDefaultedOn',
      'localAccountRuntimeDefaultedToAutoForAllUsers'
    ]) {
      expect(isTransferableSettingKey(key)).toBe(false)
    }
    expect(isTransferableSettingKey('showWorkspacePathOnCards')).toBe(true)
  })
})
