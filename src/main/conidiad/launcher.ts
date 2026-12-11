import { createHash } from 'node:crypto'
import { readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { CONIDIAD_SERVER_ENTRY_FILENAME } from '../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import {
  assertConidiadServerRuntime,
  handoffToBundledConidiad
} from './runtime-launch/conidiad-bundled-runtime'
import { CONIDIAD_EXIT_CONFIGURATION } from './serve-startup/conidiad-configuration-exit'
import { enableManagedConidiadCompileCache } from './runtime-launch/conidiad-compile-cache'

declare const CONIDIAD_SERVER_SHA256: string

let loadServer: (() => void) | undefined

try {
  if (!handoffToBundledConidiad()) {
    assertConidiadServerRuntime()
    const entry = realpathSync(process.argv[1] ?? __filename)
    const server = join(dirname(entry), CONIDIAD_SERVER_ENTRY_FILENAME)
    if (createHash('sha256').update(readFileSync(server)).digest('hex') !== CONIDIAD_SERVER_SHA256) {
      throw new Error('The Conidia server does not match its launcher')
    }
    loadServer = () => {
      enableManagedConidiadCompileCache(dirname(entry))
      createRequire(entry)(server)
    }
  }
} catch (error) {
  console.error('conidiad: failed to launch:', error)
  process.exit(CONIDIAD_EXIT_CONFIGURATION)
}

loadServer?.()
