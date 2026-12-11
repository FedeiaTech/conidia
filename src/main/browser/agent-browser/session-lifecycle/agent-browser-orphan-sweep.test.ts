import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProcessResult, ProcessSpec } from '@conidia/process-host/process-spec'

const runProcessMock = vi.fn<(spec: ProcessSpec) => Promise<ProcessResult>>()
vi.mock('@conidia/process-host', () => ({
  runProcess: (spec: ProcessSpec) => runProcessMock(spec)
}))

import { sweepOrphanedAgentBrowserSessions } from './agent-browser-orphan-sweep'

const SWEEP_OPTIONS = {
  binaryPath: '/opt/conidia/agent-browser',
  env: {},
  ownsSocketDirectory: true
}

function processResult(overrides: Partial<ProcessResult> = {}): ProcessResult {
  return {
    code: 0,
    signal: null,
    stdout: '',
    stderr: '',
    timedOut: false,
    ...overrides
  }
}

describe('sweepOrphanedAgentBrowserSessions', () => {
  const originalDisableSweep = process.env.CONIDIA_DISABLE_AGENT_BROWSER_SWEEP

  beforeEach(() => {
    delete process.env.CONIDIA_DISABLE_AGENT_BROWSER_SWEEP
    runProcessMock.mockReset()
  })

  afterEach(() => {
    if (originalDisableSweep === undefined) {
      delete process.env.CONIDIA_DISABLE_AGENT_BROWSER_SWEEP
    } else {
      process.env.CONIDIA_DISABLE_AGENT_BROWSER_SWEEP = originalDisableSweep
    }
  })

  it('reports only sessions whose close process exited cleanly without timing out', async () => {
    runProcessMock.mockImplementation(async (spec) => {
      if (spec.args?.[0] === 'session') {
        return processResult({
          stdout: JSON.stringify({
            data: {
              sessions: [
                'conidia-tab-ok',
                'conidia-tab-exit-1',
                'conidia-tab-signaled',
                'conidia-tab-timed-out',
                'conidia-tab-spawn-error',
                'conidia-tab-after'
              ]
            }
          })
        })
      }
      const sessionName = spec.args?.[1]
      if (sessionName === 'conidia-tab-exit-1') {
        return processResult({ code: 1 })
      }
      if (sessionName === 'conidia-tab-signaled') {
        return processResult({ code: null, signal: 'SIGTERM' })
      }
      if (sessionName === 'conidia-tab-timed-out') {
        return processResult({ code: 0, timedOut: true })
      }
      if (sessionName === 'conidia-tab-spawn-error') {
        throw new Error('spawn ENOENT')
      }
      return processResult()
    })

    await expect(sweepOrphanedAgentBrowserSessions(SWEEP_OPTIONS)).resolves.toEqual([
      'conidia-tab-ok',
      'conidia-tab-after'
    ])
  })

  it('ignores session list output when the list command fails', async () => {
    runProcessMock.mockResolvedValue(
      processResult({
        code: 1,
        stdout: JSON.stringify({ data: { sessions: ['conidia-tab-stale'] } })
      })
    )

    await expect(sweepOrphanedAgentBrowserSessions(SWEEP_OPTIONS)).resolves.toEqual([])
    expect(runProcessMock).toHaveBeenCalledTimes(1)
  })
})
