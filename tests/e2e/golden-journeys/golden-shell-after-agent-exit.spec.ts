import { test } from '../desktop/electron-fixtures/conidia-app'
import { expect } from '@playwright/test'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  GOLDEN_STUB_EXIT_MARKER,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { waitForRestoredTerminalInputReady } from '../terminal/readiness/restored-terminal-input-readiness'
import { focusActiveTerminalInput, waitForActivePanePtyId } from '../terminal/input/terminal'
import { waitForTerminalOutput } from '../terminal/layout/terminal-pane-operations'
import { createTerminalTabFromMenu } from '../terminal/layout/terminal-tab-menu'

test.use({ launchEnv: getGoldenStubAgentLaunchEnv() })

// Split the marker so terminal input echo cannot impersonate successful shell execution.
function buildSplitMarkerEcho(prefix: string, suffix: string): { command: string; marker: string } {
  const command =
    process.platform === 'win32'
      ? `Write-Output ('${prefix}' + '${suffix}')`
      : `echo "${prefix}""${suffix}"`
  return { command, marker: `${prefix}${suffix}` }
}

test('opens a clean live shell after an agent exits', async ({ conidiaPage }) => {
  await waitForSessionReady(conidiaPage)
  await waitForActiveWorktree(conidiaPage)
  await ensureTerminalVisible(conidiaPage)
  await configureGoldenStubAgent(conidiaPage)
  await launchGoldenStubAgentFromNewTab(conidiaPage)

  await conidiaPage.keyboard.type('exit')
  await conidiaPage.keyboard.press('Enter')
  await waitForTerminalOutput(conidiaPage, GOLDEN_STUB_EXIT_MARKER, 15_000)

  const tabsBeforeShell = await conidiaPage.locator('[data-testid="sortable-tab"]').count()
  await createTerminalTabFromMenu(conidiaPage)
  await expect(conidiaPage.locator('[data-testid="sortable-tab"]')).toHaveCount(tabsBeforeShell + 1)
  const shellPtyId = await waitForActivePanePtyId(conidiaPage)
  // A bound pane can precede transport readiness; wait or marker keystrokes may be dropped.
  expect(await waitForRestoredTerminalInputReady(conidiaPage, shellPtyId)).toBe(true)

  const afterAgent = buildSplitMarkerEcho('after-', 'agent')
  await focusActiveTerminalInput(conidiaPage)
  await conidiaPage.keyboard.type(afterAgent.command)
  await conidiaPage.keyboard.press('Enter')
  await waitForTerminalOutput(conidiaPage, afterAgent.marker, 15_000)

  const afterShiftEnter = buildSplitMarkerEcho('after-shift-', 'enter')
  await conidiaPage.keyboard.press('Shift+Enter')
  await conidiaPage.keyboard.type(afterShiftEnter.command)
  await conidiaPage.keyboard.press('Enter')
  await waitForTerminalOutput(conidiaPage, afterShiftEnter.marker, 15_000)
  await expect(conidiaPage.locator('[data-testid="sortable-tab"]')).toHaveCount(tabsBeforeShell + 1)
})
