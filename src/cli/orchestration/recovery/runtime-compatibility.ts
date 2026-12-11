import { basename } from 'node:path'
import { RuntimeClientError } from '../../runtime/connection/types'

export function resolveCompatibilityCliCommand(): 'conidia' | 'conidia-ide' | 'conidia-dev' {
  const configured = process.env.CONIDIA_CLI_COMMAND
  if (configured === 'conidia' || configured === 'conidia-ide' || configured === 'conidia-dev') {
    return configured
  }
  return process.platform === 'linux' ? 'conidia-ide' : 'conidia'
}

export function resolvePackagedWindowsCompatibilityCommand(): 'conidia' | 'conidia-ide' | undefined {
  if (process.env.CONIDIA_WINDOWS_PACKAGED_CLI_LAUNCHER !== '1') {
    return undefined
  }
  const command = process.env.CONIDIA_CLI_COMMAND
  if (command === 'conidia' || command === 'conidia-ide') {
    return command
  }
  throw new RuntimeClientError(
    'invalid_argument',
    'The packaged Conidia launcher did not provide a valid resume command. No question was created.'
  )
}

export async function flushOrchestrationStdout(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    process.stdout.write('', (error) => {
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    })
  })
}

export function isDevCliInvocation(): boolean {
  return (
    process.env.CONIDIA_DEV_CLI_INVOCATION === '1' ||
    (process.env.CONIDIA_USER_DATA_PATH?.includes('conidia-dev') ?? false)
  )
}

// Linux desktop installs the app CLI as `conidia-ide` (GNOME's screen reader owns `conidia`), while
// Conidia terminals advertise their shim via CONIDIA_CLI_COMMAND, dev launchers are `conidia-dev`, and
// SSH/headless Node CLIs stay `conidia`.
export function resolveInvokedCliCommand(): string {
  if (process.platform !== 'linux') {
    return 'conidia'
  }
  const configured = process.env.CONIDIA_CLI_COMMAND?.trim()
  if (configured) {
    return basename(configured)
  }
  if (isDevCliInvocation()) {
    return 'conidia-dev'
  }
  return process.env.ELECTRON_RUN_AS_NODE === '1' ? 'conidia-ide' : 'conidia'
}
