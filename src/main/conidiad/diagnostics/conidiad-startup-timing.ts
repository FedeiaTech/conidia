/** Startup phase timing for the real-distro lane; inert unless its launch env sets the variable. */
export const CONIDIAD_STARTUP_TIMING_ENV = 'CONIDIA_E2E_CONIDIAD_STARTUP_TIMING'

export const CONIDIAD_STARTUP_TIMING_PREFIX = '[conidiad] startup timing '

/** Each phase's start and end, in ms since this process started. */
type ConidiadStartupPhase = [name: string, startMs: number, endMs: number]

export function createConidiadStartupTiming(
  env: NodeJS.ProcessEnv = process.env,
  now: () => number = () => performance.now(),
  write: (line: string) => void = (line) => console.error(line)
) {
  const enabled = env[CONIDIAD_STARTUP_TIMING_ENV] === '1'
  const phases: ConidiadStartupPhase[] = []
  return {
    async time<T>(name: string, run: () => Promise<T>): Promise<T> {
      if (!enabled) {
        return run()
      }
      const startMs = now()
      try {
        return await run()
      } finally {
        phases.push([name, Math.round(startMs), Math.round(now())])
      }
    },
    /** One stderr line, so it lands in the slot log and never in the readiness stdout. */
    report(): void {
      if (enabled) {
        write(
          `${CONIDIAD_STARTUP_TIMING_PREFIX}${JSON.stringify({ readyMs: Math.round(now()), phases })}`
        )
      }
    }
  }
}
