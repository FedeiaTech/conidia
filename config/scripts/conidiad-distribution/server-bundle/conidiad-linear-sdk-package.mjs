import { build } from 'esbuild'
import { join } from 'node:path'
import { CONIDIAD_LINEAR_SDK_ENTRY } from '../../../../src/shared/remote-runtime/conidiad-distribution/conidiad-artifacts.ts'
import { CONIDIAD_SERVER_BUILD_TARGET } from './conidiad-entry-build.mjs'

// Bundle @linear/sdk into one CJS file for lazy require: copying would expose chunk names that change each release.
export async function stageConidiadLinearSdk(root, outputDir) {
  await build({
    stdin: {
      contents: "module.exports = require('@linear/sdk')",
      resolveDir: root,
      sourcefile: 'conidiad-linear-sdk-entry.js'
    },
    bundle: true,
    platform: 'node',
    target: CONIDIAD_SERVER_BUILD_TARGET,
    format: 'cjs',
    outfile: join(outputDir, CONIDIAD_LINEAR_SDK_ENTRY),
    minify: true,
    sourcemap: false,
    logLevel: 'error'
  })
}
