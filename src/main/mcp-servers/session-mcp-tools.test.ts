import { describe, expect, it } from 'vitest'
import type { AgentToolServer } from '../../shared/agent-tools'
import { SessionMcpTools, withSessionMcpToolsEnv } from './session-mcp-tools'

const relay = { grant: async () => ({ origin: 'http://127.0.0.1:1', token: 'token' }) }
const calendar: AgentToolServer = {
  name: 'calendar',
  url: 'https://calendar.example/mcp',
  transport: 'http',
  credential: 'calendar-credential'
}

describe('a launch bound to this run of Conidia', () => {
  it('holds only while a relay token reaches the agent, and strips token and NO_PROXY when shadowed', async () => {
    const host = { folder: '/tmp/host-list', servers: [calendar] }
    const codex = await SessionMcpTools.for(relay, { owner: null, agent: 'codex' }, { host })
    expect(codex.appBound).toBe(true)
    expect(codex.beside(['calendar']).tools.appBound).toBe(false)

    // Env-referencing agents (Claude, Pi) carry CONIDIA_MCP_TOKEN in env; shadowing must strip it too.
    const claude = await SessionMcpTools.for(relay, { owner: null, agent: 'claude' }, { host })
    expect(claude.appBound).toBe(true)
    expect(claude.env).toEqual({ CONIDIA_MCP_TOKEN: 'token' })
    expect(claude.relayed).toBe(true)
    const shadowed = claude.beside(['calendar']).tools
    expect(shadowed.appBound).toBe(false)
    expect(shadowed.env).toEqual({})
    expect(shadowed.commandEnv).toEqual({})
    expect(shadowed.relayed).toBe(false)
    expect(withSessionMcpToolsEnv({ PATH: '/usr/bin' }, shadowed)).toEqual({ PATH: '/usr/bin' })

    // An agent keeps its runtime identity token even when every host server is shadowed.
    const bot = { ownerId: 'scout', folder: '/tmp/scout' }
    const botClaude = await SessionMcpTools.for(relay, { owner: bot, agent: 'claude' }, { host })
    const ownerShadowed = botClaude.beside(['calendar']).tools
    expect(ownerShadowed.appBound).toBe(true)
    expect(ownerShadowed.env).toEqual({ CONIDIA_AGENT_TOOLS_TOKEN: 'token' })
    expect(ownerShadowed.relayed).toBe(false)
    expect(SessionMcpTools.none.appBound).toBe(false)
  })
})
