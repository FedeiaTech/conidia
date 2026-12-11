import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { conidiadTemplateMacEntitlements } = require('./packaged-conidiad-template.cjs')

const ENTITLEMENTS = '/repo/resources/build/entitlements.mac.plist'
const TEMPLATE_DIR = join('/app/Contents/Resources', 'conidiad-template')

describe('conidiadTemplateMacEntitlements', () => {
  it('gives the conidiad server binary the app entitlements', () => {
    const conidiad = join(TEMPLATE_DIR, 'targets', 'darwin-arm64', 'conidiad')
    expect(conidiadTemplateMacEntitlements(conidiad, ENTITLEMENTS)).toBe(ENTITLEMENTS)
  })

  it('signs other template binaries with default entitlements', () => {
    for (const path of [
      join('/app/Contents/Resources', 'ripgrep', 'darwin-arm64', 'rg'),
      join(TEMPLATE_DIR, 'targets', 'darwin-x64', 'conidiad-browser'),
      join(TEMPLATE_DIR, 'targets', 'darwin-x64', 'conidiad.node'),
      join(TEMPLATE_DIR, 'conidiad', 'addon.node')
    ]) {
      expect(conidiadTemplateMacEntitlements(path, ENTITLEMENTS)).toBeUndefined()
    }
  })
})
