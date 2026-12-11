import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { buildRustBinary, rustBinaryFingerprint } from './rust-binary-build.mjs'

const TERMINAL_HOST_SPEC = {
  crateName: 'conidia-terminal-host',
  wrapperScript: 'config/scripts/native-build/build-conidia-terminal-host.mjs',
  fallbackLabel: 'Node daemon'
}

export function conidiaTerminalHostFingerprint(root, platform, arch, targetTriple = 'host') {
  return rustBinaryFingerprint(TERMINAL_HOST_SPEC, root, platform, arch, targetTriple)
}

export function buildConidiaTerminalHost(
  output,
  arch = process.arch,
  { platform = process.platform, optional = false } = {}
) {
  return buildRustBinary(TERMINAL_HOST_SPEC, output, arch, { platform, optional })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const binName = process.platform === 'win32' ? 'conidia-terminal-host.exe' : 'conidia-terminal-host'
  buildConidiaTerminalHost(
    resolve('native/conidia-terminal-host/.build', `${process.platform}-${process.arch}`, binName)
  )
}
