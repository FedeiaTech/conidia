import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { adoptSessionToolCaller } from './session-tool-caller'

// A shared tool process keeps the identity of whichever chat started it.
const inherited = () => ({
  CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'token-b',
  CONIDIA_AGENT_SESSION_ID: 'chat-a',
  CONIDIA_TERMINAL_HANDLE: 'term_a',
  CONIDIA_AGENT_TOOLS_TOKEN: 'bot-a-secret'
})

describe('adoptSessionToolCaller', () => {
  it("takes the host's identity for the token, never the inherited one", async () => {
    const env: NodeJS.ProcessEnv = inherited()
    await adoptSessionToolCaller(env, async (token) =>
      token === 'token-b' ? { env: { CONIDIA_AGENT_SESSION_ID: 'chat-b' } } : { env: null }
    )
    expect(env).toEqual({
      CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'token-b',
      CONIDIA_AGENT_SESSION_ID: 'chat-b'
    })
  })

  it('runs nothing when the host names no one or cannot answer', async () => {
    for (const answer of [
      async () => ({ env: null }),
      async () => {
        throw new Error('runtime_unavailable')
      }
    ]) {
      const env: NodeJS.ProcessEnv = inherited()
      await expect(adoptSessionToolCaller(env, answer)).rejects.toThrow(/ran nothing/)
      expect(env).toEqual({ CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'token-b' })
    }
  })

  it("refuses a bot's tool whose token never arrived, and only a bot's", async () => {
    const home = await mkdtemp(join(tmpdir(), 'conidia-tool-caller-'))
    try {
      await mkdir(join(home, 'conidia-sessions'))
      await writeFile(
        join(home, 'conidia-sessions', 'local-bot.json'),
        JSON.stringify({ conidiaBot: '1' })
      )
      await writeFile(join(home, 'conidia-sessions', 'local-chat.json'), JSON.stringify({}))
      const noTrade = async () => {
        throw new Error('no token to trade')
      }
      await expect(
        adoptSessionToolCaller({ HERMES_HOME: home, HERMES_SESSION_ID: 'local-bot' }, noTrade)
      ).rejects.toThrow(/ran nothing/)
      // A delegated subagent's tool runs under its own session id, beside its chat's.
      await expect(
        adoptSessionToolCaller(
          { HERMES_HOME: home, HERMES_SESSION_ID: 'child', HERMES_SESSION_CHAT_ID: 'local-bot' },
          noTrade
        )
      ).rejects.toThrow(/ran nothing/)
      await expect(
        adoptSessionToolCaller({ HERMES_HOME: home, HERMES_SESSION_ID: 'local-chat' }, noTrade)
      ).resolves.toBeUndefined()
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('applies CLI routing env from the matching session file before trading the token', async () => {
    const home = await mkdtemp(join(tmpdir(), 'conidia-tool-caller-'))
    try {
      await mkdir(join(home, 'conidia-sessions'))
      await writeFile(
        join(home, 'conidia-sessions', 'local-b.json'),
        JSON.stringify({
          CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'token-b',
          CONIDIA_USER_DATA_PATH: '/conidia-b',
          CONIDIA_STRUCTURED_SESSION: '1',
          CONIDIA_ENVIRONMENT: '',
          CONIDIA_PAIRING_CODE: null,
          CONIDIA_RUNTIME_SOURCE_ID: 'src-b',
          CONIDIA_RUNTIME_SOURCE_INCARNATION: 'inc-b',
          CONIDIA_RUNTIME_SOURCE_PROFILE_PATH: '/conidia-b',
          UNRELATED_KEY: 'ignored'
        })
      )
      const env: NodeJS.ProcessEnv = {
        ...inherited(),
        HERMES_HOME: home,
        HERMES_SESSION_ID: 'local-b',
        CONIDIA_USER_DATA_PATH: '/stale-gateway',
        CONIDIA_ENVIRONMENT: 'stale-remote',
        CONIDIA_PAIRING_CODE: 'stale-pair',
        CONIDIA_RUNTIME_SOURCE_ID: 'stale-src'
      }
      let seenDuringTrade: Record<string, string | undefined> | undefined
      await adoptSessionToolCaller(env, async (token) => {
        seenDuringTrade = {
          CONIDIA_USER_DATA_PATH: env.CONIDIA_USER_DATA_PATH,
          CONIDIA_ENVIRONMENT: env.CONIDIA_ENVIRONMENT,
          CONIDIA_PAIRING_CODE: env.CONIDIA_PAIRING_CODE,
          CONIDIA_RUNTIME_SOURCE_ID: env.CONIDIA_RUNTIME_SOURCE_ID,
          CONIDIA_AGENT_SESSION_ID: env.CONIDIA_AGENT_SESSION_ID
        }
        return token === 'token-b' ? { env: { CONIDIA_AGENT_SESSION_ID: 'chat-b' } } : { env: null }
      })
      expect(seenDuringTrade).toEqual({
        CONIDIA_USER_DATA_PATH: '/conidia-b',
        CONIDIA_ENVIRONMENT: '',
        CONIDIA_PAIRING_CODE: undefined,
        CONIDIA_RUNTIME_SOURCE_ID: 'src-b',
        CONIDIA_AGENT_SESSION_ID: undefined
      })
      expect(env).toMatchObject({
        CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'token-b',
        CONIDIA_AGENT_SESSION_ID: 'chat-b',
        CONIDIA_USER_DATA_PATH: '/conidia-b',
        CONIDIA_STRUCTURED_SESSION: '1',
        CONIDIA_ENVIRONMENT: '',
        CONIDIA_RUNTIME_SOURCE_ID: 'src-b',
        CONIDIA_RUNTIME_SOURCE_INCARNATION: 'inc-b',
        CONIDIA_RUNTIME_SOURCE_PROFILE_PATH: '/conidia-b'
      })
      expect(env.CONIDIA_PAIRING_CODE).toBeUndefined()
      expect(env.UNRELATED_KEY).toBeUndefined()
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('adopts Antigravity file tokens only under CONIDIA_SHARED_TOOL_PROCESS_PROVIDER=antigravity and fails closed on missing or unreadable files', async () => {
    const appDataDir = await mkdtemp(join(tmpdir(), 'conidia-agy-caller-'))
    const lockedFile = join(appDataDir, 'conidia-sessions', 'conv-sandboxed.json')
    try {
      await mkdir(join(appDataDir, 'conidia-sessions'))
      await writeFile(
        join(appDataDir, 'conidia-sessions', 'conv-1.json'),
        JSON.stringify({
          CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'agy-token-1',
          CONIDIA_USER_DATA_PATH: '/conidia-agy',
          CONIDIA_STRUCTURED_SESSION: '1'
        })
      )
      await writeFile(
        join(appDataDir, 'conidia-sessions', 'conv-bot-closed.json'),
        JSON.stringify({ conidiaBot: '1' })
      )
      await writeFile(lockedFile, JSON.stringify({ CONIDIA_AGENT_SESSION_TOOL_TOKEN: 'locked' }))

      // Inside a shared Antigravity server: reads token from file and trades it.
      const sharedEnv: NodeJS.ProcessEnv = {
        CONIDIA_SHARED_TOOL_PROCESS_PROVIDER: 'antigravity',
        CONIDIA_STRUCTURED_SESSION: '1',
        ANTIGRAVITY_APP_DATA_DIR: appDataDir,
        ANTIGRAVITY_CONVERSATION_ID: 'conv-1',
        CONIDIA_AGENT_SESSION_ID: 'stale-other-chat'
      }
      await adoptSessionToolCaller(sharedEnv, async (token) =>
        token === 'agy-token-1'
          ? { env: { CONIDIA_AGENT_SESSION_ID: 'agy-chat-1' } }
          : { env: null }
      )
      expect(sharedEnv.CONIDIA_AGENT_SESSION_ID).toBe('agy-chat-1')
      expect(sharedEnv.CONIDIA_USER_DATA_PATH).toBe('/conidia-agy')

      // Standalone terminal or nested non-Antigravity structured session ignores Antigravity's file.
      for (const extra of [{}, { CONIDIA_STRUCTURED_SESSION: '1' }]) {
        const env: NodeJS.ProcessEnv = {
          ...extra,
          ANTIGRAVITY_APP_DATA_DIR: appDataDir,
          ANTIGRAVITY_CONVERSATION_ID: 'conv-1'
        }
        let traded = false
        await adoptSessionToolCaller(env, async () => {
          traded = true
          return { env: null }
        })
        expect(traded).toBe(false)
      }

      // Under CONIDIA_SHARED_TOOL_PROCESS_PROVIDER=antigravity: missing id, absent file, and closed-agent
      // sentinel ALL fail closed (never falling through as CLI owner).
      const noTrade = async () => ({ env: null })
      await expect(
        adoptSessionToolCaller(
          {
            CONIDIA_SHARED_TOOL_PROCESS_PROVIDER: 'antigravity',
            ANTIGRAVITY_APP_DATA_DIR: appDataDir
          },
          noTrade
        )
      ).rejects.toThrow(/ran nothing/)
      await expect(
        adoptSessionToolCaller(
          {
            CONIDIA_SHARED_TOOL_PROCESS_PROVIDER: 'antigravity',
            ANTIGRAVITY_APP_DATA_DIR: appDataDir,
            ANTIGRAVITY_CONVERSATION_ID: 'conv-absent'
          },
          noTrade
        )
      ).rejects.toThrow(/ran nothing/)
      await expect(
        adoptSessionToolCaller(
          {
            CONIDIA_SHARED_TOOL_PROCESS_PROVIDER: 'antigravity',
            ANTIGRAVITY_APP_DATA_DIR: appDataDir,
            ANTIGRAVITY_CONVERSATION_ID: 'conv-bot-closed'
          },
          noTrade
        )
      ).rejects.toThrow(/ran nothing/)

      // Simulating macOS Seatbelt sandbox blocking reads (EACCES): must fail closed, never become owner.
      if (process.platform !== 'win32' && process.getuid?.() !== 0) {
        await chmod(lockedFile, 0o000)
        await expect(
          adoptSessionToolCaller(
            {
              CONIDIA_SHARED_TOOL_PROCESS_PROVIDER: 'antigravity',
              ANTIGRAVITY_APP_DATA_DIR: appDataDir,
              ANTIGRAVITY_CONVERSATION_ID: 'conv-sandboxed'
            },
            noTrade
          )
        ).rejects.toThrow(/BypassSandbox: true/)
      }
    } finally {
      await chmod(lockedFile, 0o600).catch(() => undefined)
      await rm(appDataDir, { recursive: true, force: true })
    }
  })
})
