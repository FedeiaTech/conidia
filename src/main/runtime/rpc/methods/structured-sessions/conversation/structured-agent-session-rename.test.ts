import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AGENT_LAUNCH_RUNTIME_CAPABILITY } from '../../../../../../shared/agent-launch/contracts/agent-launch-runtime-capability'
import {
  AGENT_SESSION_RENAME_ONLY_CLIENT_CAPABILITY,
  PI_STRUCTURED_DIALOGS_RUNTIME_CAPABILITY,
  STRUCTURED_AGENT_SESSION_REGISTERED_AGENTS_RUNTIME_CAPABILITY
} from '../../../../../../shared/agent-session/capabilities/structured-agent-session-surface-capabilities'
import SyncDatabase from '../../../../../sqlite/sync-database'
import { setStructuredAgentSessionHost } from '../../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { STRUCTURED_AGENT_SESSION_RENAME_METHODS } from './structured-agent-session-rename'
import {
  call,
  clearStructuredHostStub,
  hostCalls,
  hostStub
} from '../protocol/structured-agent-session-rpc.test-fixture'
import {
  SESSION,
  STRUCTURED_MOBILE_CLIENT
} from '../protocol/structured-agent-session-rpc-client.test-fixture'

const PAIRED_CLI = {
  clientKind: 'runtime' as const,
  clientCapabilities: [AGENT_LAUNCH_RUNTIME_CAPABILITY, AGENT_SESSION_RENAME_ONLY_CLIENT_CAPABILITY]
}

const MOBILE_SPOOFING_RENAME_ONLY = {
  clientKind: 'mobile' as const,
  clientCapabilities: [AGENT_SESSION_RENAME_ONLY_CLIENT_CAPABILITY]
}

const MOBILE_WITH_PI = {
  ...STRUCTURED_MOBILE_CLIENT,
  clientCapabilities: [
    ...STRUCTURED_MOBILE_CLIENT.clientCapabilities,
    STRUCTURED_AGENT_SESSION_REGISTERED_AGENTS_RUNTIME_CAPABILITY,
    PI_STRUCTURED_DIALOGS_RUNTIME_CAPABILITY
  ]
}

const CAPABILITY_MISSING = {
  ok: false,
  error: {
    message: 'structured_agent_session_unsupported',
    data: {
      refusal: {
        code: 'structured_agent_session_unsupported',
        details: { reason: 'clientCapabilityMissing' }
      }
    }
  }
}

let db: SyncDatabase
let install: ReturnType<typeof vi.fn>

function rename(sessionId: string, client?: Parameters<typeof call>[2], name = 'Renamed chat') {
  return call(
    'agentSession.rename',
    { sessionId, name },
    client,
    {
      getOrchestrationDb: () => ({ db }),
      ensureStructuredAgentSessionHost: install
    },
    STRUCTURED_AGENT_SESSION_RENAME_METHODS
  )
}

function installHost(sessionAgent: (sessionId: string) => string | null = () => 'codex'): void {
  setStructuredAgentSessionHost(Object.assign(hostStub(), { sessionAgent: vi.fn(sessionAgent) }))
}

beforeEach(() => {
  db = new SyncDatabase(':memory:')
  install = vi.fn(async () => {
    installHost()
  })
  installHost()
})

afterEach(() => {
  clearStructuredHostStub()
  db.close()
})

describe('agentSession.rename access and capability gates', () => {
  it('blocks paired mobile from using the CLI rename-only capability bypass', async () => {
    const regular = await rename(SESSION, MOBILE_SPOOFING_RENAME_ONLY)
    expect(regular).toMatchObject(CAPABILITY_MISSING)

    expect(hostCalls.setUserConversationName).not.toHaveBeenCalled()

    clearStructuredHostStub()
    await expect(rename(SESSION, MOBILE_SPOOFING_RENAME_ONLY)).resolves.toMatchObject(
      CAPABILITY_MISSING
    )
    expect(install).not.toHaveBeenCalled()
  })

  it('allows legitimate paired CLI, stock mobile, and local owner renames while keeping audience checks', async () => {
    await expect(rename(SESSION, PAIRED_CLI, 'CLI title')).resolves.toMatchObject({
      ok: true,
      result: { name: 'CLI title', applied: true }
    })

    await expect(rename(SESSION, STRUCTURED_MOBILE_CLIENT, 'Phone title')).resolves.toMatchObject({
      ok: true,
      result: { name: 'Phone title', applied: true }
    })

    await expect(rename(SESSION, undefined, 'Owner title')).resolves.toMatchObject({
      ok: true,
      result: { name: 'Owner title', applied: true }
    })

    installHost(() => 'pi')
    await expect(rename(SESSION, STRUCTURED_MOBILE_CLIENT)).resolves.toMatchObject(
      CAPABILITY_MISSING
    )
    await expect(rename(SESSION, MOBILE_WITH_PI, 'Pi phone title')).resolves.toMatchObject({
      ok: true,
      result: { name: 'Pi phone title', applied: true }
    })
    await expect(rename(SESSION, PAIRED_CLI, 'Pi CLI title')).resolves.toMatchObject({
      ok: true,
      result: { name: 'Pi CLI title', applied: true }
    })
  })
})
