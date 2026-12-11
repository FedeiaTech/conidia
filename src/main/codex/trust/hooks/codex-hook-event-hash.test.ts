import { describe, expect, it } from 'vitest'

import { computeCodexTrustedHash as computeTrustedHash } from '../identity/codex-trust-identity'
import type { CodexTrustEntry } from '../toml/config-toml-trust'

// Pins our computed hash; the SessionEnd cases below check the algorithm against real Codex output.
const CONIDIA_FORM_1_COMMAND =
  ': conidia-agent-hook-form=1; if [ -n "${CONIDIA_PANE_KEY-}" ] && [ -n "${CONIDIA_AGENT_HOOK_ROOT-}" ] && [ -f "${CONIDIA_AGENT_HOOK_ROOT-}/agent-hooks/codex-hook.sh" ]; then /bin/sh "${CONIDIA_AGENT_HOOK_ROOT-}/agent-hooks/codex-hook.sh" || :; elif [ -z "${CONIDIA_AGENT_HOOK_ROOT-}" ] && [ -n "${CONIDIA_PANE_KEY-}" ] && [ -n "${CONIDIA_AGENT_HOOK_PORT-}" ] && [ -f "${HOME-}/.conidia/agent-hooks/codex-hook.sh" ]; then /bin/sh "${HOME-}/.conidia/agent-hooks/codex-hook.sh" || :; else { command -p cat 2>/dev/null || cat; } >/dev/null 2>&1 || :; fi'
const PINNED_INTERRUPT_HASH =
  'sha256:ec69284111905f31285fd45b66c2000bc11f364d5f8b952358ab76dc6d9eec49'

const INTERRUPT_ENTRY: CodexTrustEntry = {
  sourcePath: '/home/dev/.codex/hooks.json',
  eventLabel: 'interrupt',
  groupIndex: 0,
  handlerIndex: 0,
  command: CONIDIA_FORM_1_COMMAND,
  timeoutSec: 3
}

describe('the managed Codex Interrupt hook', () => {
  it('keeps a stable hash for the Interrupt hook', () => {
    expect(computeTrustedHash(INTERRUPT_ENTRY)).toBe(PINNED_INTERRUPT_HASH)
  })
})

// Frozen from codex-cli 0.162.1 and 0.170.0 hooks/list for this command.
const PROBE_COMMAND = 'node -e "process.exit(0)"'

describe('the SessionEnd hook', () => {
  it.each<
    [string, Omit<CodexTrustEntry, 'sourcePath' | 'groupIndex' | 'handlerIndex' | 'command'>]
  >([
    [
      'sha256:9a8e5508f1534981f66caf8ad29fe27d669188ee71e2d6e3ef56d8e65390f578',
      { eventLabel: 'session_end' }
    ],
    [
      'sha256:b4f5513d145df2d6d400f79b73a8f6e1a4eaa96484fbe4b793e802d7906e9e02',
      { eventLabel: 'session_end', matcher: 'other', timeoutSec: 9 }
    ]
  ])('reproduces the hash real Codex computed (%s)', (hash, entry) => {
    expect(
      computeTrustedHash({
        sourcePath: '/home/dev/.codex/hooks.json',
        groupIndex: 0,
        handlerIndex: 0,
        command: PROBE_COMMAND,
        ...entry
      })
    ).toBe(hash)
  })
})
