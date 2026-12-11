import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { access, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createElectronHomeIsolation } from '../electron-fixtures/electron-home-isolation'

const execFileAsync = promisify(execFile)
const RUNTIME_METADATA_FILE = 'conidia-runtime.json'
let conidiaDevUserDataPath: string | null = null
let conidiaServeProcess: ChildProcess | null = null
let conidiaServeStdout = ''
let conidiaServeStderr = ''

export type CliResult = {
  stdout: string
  stderr: string
}

type RunConidiaCliOptions = {
  retryMissingRuntimeMetadata?: boolean
}

export async function runConidiaCli(
  args: string[],
  options: RunConidiaCliOptions = {}
): Promise<CliResult> {
  try {
    return await runConidiaCliOnce(args)
  } catch (error) {
    if (
      options.retryMissingRuntimeMetadata !== false &&
      isMissingRuntimeMetadataError(args, error)
    ) {
      // Windows can lose the dev runtime while launching the fixture app; reopen once before the desktop action.
      await ensureConidiaRuntimeLaunched()
      return await runConidiaCliOnce(args)
    }
    throw error
  }
}

async function runConidiaCliOnce(args: string[]): Promise<CliResult> {
  const devCli = join(process.cwd(), 'config/scripts/development/launch/conidia-dev.mjs')
  const command = process.env.CONIDIA_COMPUTER_CLI ?? process.execPath
  const cliArgs = process.env.CONIDIA_COMPUTER_CLI ? args : [devCli, ...args]
  const env = process.env.CONIDIA_COMPUTER_CLI
    ? { ...process.env }
    : await createComputerE2ERuntimeEnv()
  try {
    const result = await execFileAsync(command, cliArgs, {
      env,
      maxBuffer: 20 * 1024 * 1024
    })
    return { stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    if (error && typeof error === 'object' && 'stdout' in error && 'stderr' in error) {
      const output = error as { message: string; stdout: string; stderr: string }
      throw new Error(`${output.message}\nstdout:\n${output.stdout}\nstderr:\n${output.stderr}`)
    }
    throw error
  }
}

export async function ensureConidiaRuntimeLaunched(): Promise<void> {
  if (!process.env.CONIDIA_COMPUTER_CLI && process.platform === 'win32') {
    await ensureConidiaRuntimeServed()
    return
  }
  await runConidiaCli(['open', '--json'], { retryMissingRuntimeMetadata: false })
  await waitForConidiaRuntimeReady()
}

export async function stopConidiaRuntime(): Promise<void> {
  const processToStop = conidiaServeProcess
  if (!processToStop?.pid) {
    return
  }
  conidiaServeProcess = null
  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill.exe', ['/PID', String(processToStop.pid), '/T', '/F'])
    } catch {
      // The foreground test runtime may already have exited.
    }
    return
  }
  processToStop.kill()
}

export function parseJsonOutput<T>(stdout: string): T {
  return JSON.parse(stdout) as T
}

async function getComputerE2eConidiaDevUserDataPath(): Promise<string> {
  if (!conidiaDevUserDataPath) {
    // Use a fresh profile so a retained dev runtime cannot execute stale provider code.
    conidiaDevUserDataPath = await mkdtemp(join(tmpdir(), 'conidia-computer-runtime-'))
  }
  return conidiaDevUserDataPath
}

async function waitForConidiaRuntimeReady(): Promise<void> {
  const userDataPath = await getComputerE2eConidiaDevUserDataPath()
  const metadataPath = join(userDataPath, RUNTIME_METADATA_FILE)
  const deadline = Date.now() + 15000
  let lastError: unknown = null

  while (Date.now() < deadline) {
    try {
      await access(metadataPath)
      const status = parseJsonOutput<{
        result: { runtime: { reachable: boolean } }
      }>((await runConidiaCli(['status', '--json'], { retryMissingRuntimeMetadata: false })).stdout)
      if (status.result.runtime.reachable) {
        return
      }
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }

  const detail = [
    lastError instanceof Error ? `Last error: ${lastError.message}` : null,
    conidiaServeStdout.trim() ? `serve stdout: ${conidiaServeStdout.trim()}` : null,
    conidiaServeStderr.trim() ? `serve stderr: ${conidiaServeStderr.trim()}` : null
  ]
    .filter(Boolean)
    .join(' ')
  throw new Error(`Conidia runtime metadata was not ready at ${metadataPath}.${detail}`)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function ensureConidiaRuntimeServed(): Promise<void> {
  if (!conidiaServeProcess || conidiaServeProcess.exitCode !== null) {
    const devCli = join(process.cwd(), 'config/scripts/development/launch/conidia-dev.mjs')
    const env = await createComputerE2ERuntimeEnv()
    conidiaServeStdout = ''
    conidiaServeStderr = ''
    conidiaServeProcess = spawn(process.execPath, [devCli, 'serve', '--no-pairing', '--json'], {
      env,
      windowsHide: true
    })
    conidiaServeProcess.stdout?.on('data', (chunk) => {
      conidiaServeStdout += String(chunk)
    })
    conidiaServeProcess.stderr?.on('data', (chunk) => {
      conidiaServeStderr += String(chunk)
    })
    conidiaServeProcess.once('exit', () => {
      conidiaServeProcess = null
    })
    process.once('exit', () => {
      conidiaServeProcess?.kill()
    })
  }
  await waitForConidiaRuntimeReady()
}

async function createComputerE2ERuntimeEnv(): Promise<NodeJS.ProcessEnv> {
  const userDataDir =
    process.env.CONIDIA_DEV_USER_DATA_PATH ?? (await getComputerE2eConidiaDevUserDataPath())
  // Strip ELECTRON_RUN_AS_NODE or the Electron child runs as plain Node.
  const { ELECTRON_RUN_AS_NODE: _electronRunAsNode, ...inheritedEnv } = process.env
  void _electronRunAsNode
  const isolation = createElectronHomeIsolation({
    inheritedEnv,
    launchEnv: {},
    extraEnv: {},
    userDataDir
  })
  return {
    ...isolation.env,
    // Keep CLI and Electron on the same runtime metadata while fixture HOME/Codex isolation remains in force.
    CONIDIA_DEV_USER_DATA_PATH: userDataDir
  }
}

function isMissingRuntimeMetadataError(args: string[], error: unknown): boolean {
  if (args[0] !== 'computer') {
    return false
  }
  if (!error || typeof error !== 'object' || !('message' in error)) {
    return false
  }
  const message = String((error as { message?: unknown }).message)
  return (
    message.includes('"code": "runtime_unavailable"') &&
    message.includes('Could not read Conidia runtime metadata')
  )
}
