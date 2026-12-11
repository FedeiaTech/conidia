import { describe, expect, it } from 'vitest'
import { pluginInstallTrustee } from './plugin-repository-link'

const MIRROR_URL = 'https://github.com/FedeiaTech/conidia-community-mirror.git'

describe('pluginInstallTrustee', () => {
  it('names the publisher of a community plugin mirrored in Conidia’s organization (#50922)', () => {
    expect(
      pluginInstallTrustee({
        url: MIRROR_URL,
        publisher: 'harsh97',
        catalogUrl: 'https://github.com/FedeiaTech/conidia-community-plugins.git'
      })
    ).toBe('harsh97')
  })

  it('names the repository owner for a Conidia repository listed by any other catalog', () => {
    expect(
      pluginInstallTrustee({
        url: MIRROR_URL,
        publisher: 'harsh97',
        catalogUrl: 'https://github.com/mallory/conidia-catalog.git'
      })
    ).toBe('FedeiaTech')
  })

  it('names the repository owner elsewhere, whatever publisher a catalog claims', () => {
    expect(
      pluginInstallTrustee({
        url: 'git@github.com:mallory/plugin.git',
        publisher: 'harsh97',
        catalogUrl: 'https://github.com/FedeiaTech/conidia-community-plugins.git'
      })
    ).toBe('mallory')
  })
})
