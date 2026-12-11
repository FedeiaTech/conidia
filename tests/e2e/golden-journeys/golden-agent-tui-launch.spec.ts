import { test } from '../desktop/electron-fixtures/conidia-app'
import { expect } from '@playwright/test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { focusActiveTerminalInput } from '../terminal/input/terminal'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

test('launches an agent TUI with a live multiline composer', async ({ conidiaPage }) => {
  await waitForSessionReady(conidiaPage)
  await waitForActiveWorktree(conidiaPage)
  await ensureTerminalVisible(conidiaPage)
  await configureGoldenStubAgent(conidiaPage)
  await launchGoldenStubAgentFromNewTab(conidiaPage)

  const activeTab = conidiaPage.locator('[data-testid="sortable-tab"][data-active="true"]')
  await expect(activeTab).toHaveAttribute('data-tab-title', /Codex|Golden Stub Agent/i)

  await focusActiveTerminalInput(conidiaPage)
  await conidiaPage.keyboard.type('hello from e2e')
  await conidiaPage.keyboard.press('Shift+Enter')
  await conidiaPage.keyboard.type('second line')

  await expect
    .poll(() => getTerminalContent(conidiaPage), { timeout: 10_000 })
    .toContain('> hello from e2e\r\n  second line')
  expect(await getTerminalContent(conidiaPage)).not.toContain('GOLDEN_STUB_AGENT_SUBMITTED')
})
