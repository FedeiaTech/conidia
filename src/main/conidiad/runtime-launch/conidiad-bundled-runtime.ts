import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { constants } from 'node:os'
import { spawnProcess } from '@conidia/process-host'
import { isBunCompiledExecutable, resolveConidiadInstallRoot } from '../host-runtime/conidiad-app-paths'
import { CONIDIAD_EXIT_CONFIGURATION } from '../serve-startup/conidiad-configuration-exit'
import {
  CONIDIAD_NODE_RUNTIME_MARKER_FILENAME,
  CONIDIAD_SERVER_TARGET_FILENAME,
  CONIDIAD_VERSION_FILENAME,
  conidiadNodeRuntimeRelativePath
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { conidiadStandaloneExecutable } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-executable'
import { NODE_RUNTIME_PIN, nodeRuntimeAsset } from '../../../shared/node-runtime/node-runtime-pin'

export class ConidiadBundledRuntimeError extends Error {}
export const CONIDIAD_BUNDLED_LAUNCHER_ENV = 'CONIDIA_BUNDLED_LAUNCHER_CHANNEL'

/** Null for unpackaged entries; reject torn/foreign runtime references in packaged slots. */
export function resolveBundledConidiadRuntime(directory: string): string | null {
  const markerPath = join(directory, CONIDIAD_NODE_RUNTIME_MARKER_FILENAME)
  const targetPath = join(directory, CONIDIAD_SERVER_TARGET_FILENAME)
  const hasMarker = existsSync(markerPath)
  const hasTarget = existsSync(targetPath)
  if (!hasMarker && isBunCompiledExecutable()) {
    return join(directory, conidiadStandaloneExecutable(process.platform))
  }
  if (!hasMarker && !hasTarget) {
    if (!existsSync(join(directory, CONIDIAD_VERSION_FILENAME))) {
      return null
    }
  }
  if (!hasTarget) {
    throw new ConidiadBundledRuntimeError('The bundled Conidia runtime target is missing')
  }
  if (!hasMarker) {
    throw new ConidiadBundledRuntimeError('The bundled Conidia runtime reference is missing')
  }
  const target = readFileSync(targetPath, 'utf8').trim()
  // Compat targets use the same Node version built for older glibc.
  const asset = nodeRuntimeAsset(target)
  if (!asset) {
    throw new ConidiadBundledRuntimeError(`The bundled Conidia runtime target is invalid: ${target}`)
  }
  const executableSha256 = readFileSync(markerPath, 'utf8').trim()
  // Validate the exact runtime pin: this marker becomes a path segment.
  if (executableSha256 !== asset.executableSha256) {
    throw new ConidiadBundledRuntimeError(
      `The bundled Conidia runtime reference does not name Node ${NODE_RUNTIME_PIN.version}`
    )
  }
  const runtime = join(directory, ...conidiadNodeRuntimeRelativePath(target, executableSha256))
  if (!existsSync(runtime)) {
    throw new ConidiadBundledRuntimeError('The bundled Conidia runtime is missing')
  }
  return runtime
}

export function resolveBundledConidiadSlot(script = process.argv[1]): string {
  return resolveConidiadInstallRoot(
    isBunCompiledExecutable(script) ? script : script && realpathSync(script)
  )
}

export function isRunningAsBundledConidiadRuntime(directory: string): boolean {
  const runtime = resolveBundledConidiadRuntime(directory)
  return runtime !== null && realpathSync(process.execPath) === realpathSync(runtime)
}

/** Reject substituted runtimes before opening profile state. */
export function assertConidiadServerRuntime(): void {
  if (isBunCompiledExecutable()) {
    return
  }
  if (Number(process.versions.node.split('.')[0]) < 24) {
    throw new ConidiadBundledRuntimeError('The Conidia server requires Node.js 24 or newer')
  }
  const directory = resolveBundledConidiadSlot()
  const runtime = resolveBundledConidiadRuntime(directory)
  if (runtime && !isRunningAsBundledConidiadRuntime(directory)) {
    throw new ConidiadBundledRuntimeError('Start the Conidia server with its bundled Node.js runtime')
  }
  if (runtime && process.versions.node !== NODE_RUNTIME_PIN.version) {
    throw new ConidiadBundledRuntimeError(
      `The bundled Conidia runtime must be Node ${NODE_RUNTIME_PIN.version}`
    )
  }
}

/** Hand old service commands to pinned Node before they can open profile state. */
export function handoffToBundledConidiad(): boolean {
  const script = process.argv[1]
  if (!script) {
    return false
  }
  const entry = realpathSync(script)
  const runtime = resolveBundledConidiadRuntime(dirname(entry))
  if (!runtime) {
    return false
  }
  if (realpathSync(process.execPath) === realpathSync(runtime)) {
    if (process.versions.node !== NODE_RUNTIME_PIN.version) {
      throw new ConidiadBundledRuntimeError(
        `The bundled Conidia runtime must be Node ${NODE_RUNTIME_PIN.version}`
      )
    }
    return false
  }
  const child = spawnProcess({
    program: runtime,
    args: [entry, ...process.argv.slice(2)],
    env: { ...process.env, [CONIDIAD_BUNDLED_LAUNCHER_ENV]: '1' },
    // Detach so Windows child jobs cannot kill the runtime before launcher-disconnect cleanup.
    detached: true,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc']
  })
  // Node resets nohup; stop through INT/TERM or owner loss instead.
  const ignoreHangup = (): void => {}
  if (process.platform !== 'win32') {
    process.on('SIGHUP', ignoreHangup)
  }
  const forwards = (['SIGINT', 'SIGTERM'] as const).map((signal) => {
    const forward = (): void => {
      if (process.platform === 'win32') {
        // Detached Windows children have their own console; disconnect allows durable shutdown.
        if (child.connected) {
          child.disconnect()
        }
      } else {
        child.kill(signal)
      }
    }
    process.on(signal, forward)
    return { signal, forward }
  })
  const cleanup = (): void => {
    process.off('SIGHUP', ignoreHangup)
    for (const { signal, forward } of forwards) {
      process.off(signal, forward)
    }
  }
  child.once('error', (error) => {
    cleanup()
    console.error('conidiad: could not start the bundled runtime:', error.message)
    process.exit(CONIDIAD_EXIT_CONFIGURATION)
  })
  child.once('exit', (code, signal) => {
    cleanup()
    if (signal && process.platform !== 'win32') {
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? (signal ? 128 + constants.signals[signal] : 1))
  })
  return true
}
