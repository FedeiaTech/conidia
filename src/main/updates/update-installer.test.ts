import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import { parseUpdateManifest } from '../../shared/updates/update-install'
import {
  installLatestUpdate,
  SILENT_UPDATE_ARGS,
  type UpdateInstallerDeps
} from './update-installer'

const INSTALLER = new TextEncoder().encode('fake installer bytes')
const SHA = createHash('sha512').update(INSTALLER).digest('base64')

function manifest(
  overrides: { version?: string; sha512?: string; size?: number; path?: string } = {}
): string {
  const path = overrides.path ?? 'conidia-windows-setup.exe'
  return [
    `version: ${overrides.version ?? '0.3.0'}`,
    'files:',
    `  - url: ${path}`,
    `    sha512: ${overrides.sha512 ?? SHA}`,
    `    size: ${overrides.size ?? INSTALLER.byteLength}`,
    `path: ${path}`,
    `sha512: ${overrides.sha512 ?? SHA}`
  ].join('\n')
}

function deps(
  manifestText: string,
  installer = INSTALLER
): UpdateInstallerDeps & {
  urls: string[]
} {
  const urls: string[] = []
  return {
    urls,
    currentVersion: '0.2.0',
    platform: 'win32',
    tempDir: 'C:\\Temp',
    fetch: vi.fn(async (url: string) => {
      urls.push(url)
      return url.endsWith('latest.yml')
        ? new Response(manifestText)
        : new Response(installer.slice().buffer)
    }),
    writeInstaller: vi.fn(async () => {}),
    launchInstaller: vi.fn(),
    quit: vi.fn()
  }
}

describe('parseUpdateManifest', () => {
  it('reads version, installer name, hash and size', () => {
    expect(parseUpdateManifest(manifest())).toEqual({
      version: '0.3.0',
      fileName: 'conidia-windows-setup.exe',
      sha512: SHA,
      size: INSTALLER.byteLength
    })
  })

  it.each([
    ['a path with folders', manifest({ path: '../evil.exe' })],
    ['a non-installer file', manifest({ path: 'notes.txt' })],
    ['an invalid version', manifest({ version: 'latest' })],
    ['broken yaml', 'version: [']
  ])('rejects %s', (_name, text) => {
    expect(parseUpdateManifest(text)).toBeNull()
  })
})

describe('installLatestUpdate', () => {
  it('downloads the verified installer, runs it silently and quits', async () => {
    const d = deps(manifest())
    await expect(installLatestUpdate(d)).resolves.toEqual({
      ok: true,
      status: 'installing',
      version: '0.3.0'
    })
    expect(d.urls).toEqual([
      'https://github.com/FedeiaTech/conidia/releases/latest/download/latest.yml',
      'https://github.com/FedeiaTech/conidia/releases/download/v0.3.0/conidia-windows-setup.exe'
    ])
    const path = 'C:\\Temp\\conidia-update-0.3.0\\conidia-windows-setup.exe'
    expect(d.writeInstaller).toHaveBeenCalledWith(
      expect.stringContaining('conidia-update-0.3.0'),
      INSTALLER
    )
    expect(vi.mocked(d.writeInstaller).mock.calls[0][0].replace(/\//g, '\\')).toBe(path)
    expect(d.launchInstaller).toHaveBeenCalledWith(expect.any(String), SILENT_UPDATE_ARGS)
    expect(d.quit).toHaveBeenCalledOnce()
  })

  it('does nothing when the latest release is not newer', async () => {
    const d = deps(manifest({ version: '0.2.0' }))
    await expect(installLatestUpdate(d)).resolves.toEqual({ ok: true, status: 'up-to-date' })
    expect(d.urls).toHaveLength(1)
    expect(d.launchInstaller).not.toHaveBeenCalled()
  })

  it('refuses an installer whose hash does not match', async () => {
    const d = deps(manifest(), new TextEncoder().encode('tampered bytes!!!!!!'))
    await expect(installLatestUpdate(d)).resolves.toEqual({
      ok: false,
      error: 'The downloaded update does not match the published one.'
    })
    expect(d.writeInstaller).not.toHaveBeenCalled()
    expect(d.launchInstaller).not.toHaveBeenCalled()
    expect(d.quit).not.toHaveBeenCalled()
  })

  it('refuses an incomplete download', async () => {
    const d = deps(manifest({ size: INSTALLER.byteLength + 1 }))
    await expect(installLatestUpdate(d)).resolves.toEqual({
      ok: false,
      error: 'The downloaded update is incomplete. Try again.'
    })
    expect(d.launchInstaller).not.toHaveBeenCalled()
  })

  it('reports a failed manifest download', async () => {
    const d = deps(manifest())
    d.fetch = vi.fn(async () => new Response('', { status: 404 }))
    await expect(installLatestUpdate(d)).resolves.toEqual({
      ok: false,
      error: 'Could not read the latest release (404).'
    })
  })

  it('only runs on Windows', async () => {
    const d = { ...deps(manifest()), platform: 'linux' as const }
    await expect(installLatestUpdate(d)).resolves.toEqual({
      ok: false,
      error: 'Automatic updates are only available on Windows.'
    })
  })

  it('joins a second request while one is running', async () => {
    const d = deps(manifest())
    const [a, b] = await Promise.all([installLatestUpdate(d), installLatestUpdate(d)])
    expect(a).toEqual(b)
    expect(d.launchInstaller).toHaveBeenCalledOnce()
  })
})
