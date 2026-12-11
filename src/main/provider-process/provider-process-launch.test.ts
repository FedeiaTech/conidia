import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveProviderChildEnv } from './provider-process-launch'

describe('resolveProviderChildEnv', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  // zsh honors exported ARGV0, so agent tool shells ran host commands as `conidia-ide`.
  it('keeps the AppImage runtime out of Linux provider children', () => {
    vi.spyOn(process, 'platform', 'get').mockReturnValue('linux')
    const env = resolveProviderChildEnv(
      {
        env: {
          PATH: '/home/u/.config/conidia/linux-conidia-cli-shim:/tmp/.mount_conidiaX/usr/bin:/usr/bin',
          CONIDIA_CLI_COMMAND: '/home/u/.config/conidia/linux-conidia-cli-shim/conidia'
        }
      },
      {
        APPIMAGE: '/home/u/Conidia.AppImage',
        APPDIR: '/tmp/.mount_conidiaX',
        ARGV0: 'conidia-ide',
        OWD: '/home/u',
        LD_LIBRARY_PATH: '/tmp/.mount_conidiaX/usr/lib',
        PATH: '/usr/bin',
        HOME: '/home/u'
      }
    )

    expect(env).toEqual({
      PATH: '/home/u/.config/conidia/linux-conidia-cli-shim:/usr/bin',
      CONIDIA_CLI_COMMAND: '/home/u/.config/conidia/linux-conidia-cli-shim/conidia',
      HOME: '/home/u'
    })
  })
})
