import { describe, expect, it } from 'vitest'
import { conidiadServeProcessSpec } from './serve-conidiad-launch'

const nodeSelection = {
  kind: 'conidiad',
  runtime: '/runtimes/node-abc/bin/node',
  entry: '/slots/1.0.0/conidiad-server.js',
  version: '1.0.0+abc'
} as const

const standaloneSelection = {
  kind: 'conidiad',
  runtime: '/slots/1.0.0/conidiad',
  entry: '',
  version: '1.0.0+abc'
} as const

describe('conidiadServeProcessSpec', () => {
  it('runs a Node selection’s entry from its slot directory', () => {
    const spec = conidiadServeProcessSpec(nodeSelection, {}, '/profile', {})
    expect(spec.program).toBe(nodeSelection.runtime)
    expect(spec.args?.[0]).toBe(nodeSelection.entry)
    expect(spec.cwd).toBe('/slots/1.0.0')
  })

  // the standalone tarball's launcher exports BUN_BE_BUN=1 for the CLI; passing the empty
  // entry or that variable through would run the compiled conidiad as a plain Bun interpreter of ''.
  it('spawns a standalone selection without an entry argument or BUN_BE_BUN', () => {
    const spec = conidiadServeProcessSpec(standaloneSelection, { port: '0' }, '/profile', {
      BUN_BE_BUN: '1'
    })
    expect(spec.program).toBe(standaloneSelection.runtime)
    expect(spec.args).not.toContain('')
    expect(spec.args).toContain('--port')
    expect(spec.cwd).toBe('/slots/1.0.0')
    expect(spec.env).not.toHaveProperty('BUN_BE_BUN')
  })
})
