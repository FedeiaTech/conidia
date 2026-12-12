import type { ElectronApplication, Page } from '@playwright/test'
import { test } from '../desktop/electron-fixtures/conidia-app'
import { expect } from '@playwright/test'
import { chooseOnboardingAgentSurface } from '../desktop/renderer-probes/onboarding-navigation'
import {
  ensureTerminalVisible,
  waitForActiveWorktree,
  waitForSessionReady
} from '../desktop/renderer-probes/store'
import { focusActiveTerminalInput, waitForActivePanePtyId } from '../terminal/input/terminal'
import {
  waitForActiveTerminalManager,
  waitForTerminalOutput
} from '../terminal/layout/terminal-pane-operations'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  GOLDEN_STUB_EXIT_MARKER,
  GOLDEN_STUB_READY_MARKER
} from './golden-stub-agent'

test.use({
  dismissOnboarding: false,
  seedTestRepo: false,
  launchEnv: getGoldenStubAgentLaunchEnv(),
  screenshot: 'off',
  trace: { mode: 'retain-on-failure', screenshots: false, snapshots: false }
})

async function completeOnboarding(page: Page): Promise<void> {
  const footer = page.locator('[data-onboarding-modal] footer')
  const heading = page.locator('[data-onboarding-modal]').getByRole('heading').first()
  for (let step = 0; step < 5; step += 1) {
    const title = await heading.innerText()
    await footer.getByRole('button', { name: /^Continue\b/ }).click()
    if (/Set up notifications/i.test(title)) {
      break
    }
    await expect(heading).not.toHaveText(title)
  }
  await expect(page.locator('[data-onboarding-overlay]')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: /Add a project/i })).toHaveCount(0)
}

async function assertLiveHomeTerminal(electronApp: ElectronApplication, conidiaPage: Page) {
  const homePath = await electronApp.evaluate(({ app }) => app.getPath('home'))
  await waitForActiveWorktree(conidiaPage)
  await ensureTerminalVisible(conidiaPage, 30_000)
  await waitForActiveTerminalManager(conidiaPage, 30_000)
  const ptyId = await waitForActivePanePtyId(conidiaPage, 30_000)
  await expect.poll(() => conidiaPage.evaluate((id) => window.api.pty.hasPty(id), ptyId)).toBe(true)
  await waitForTerminalOutput(conidiaPage, GOLDEN_STUB_READY_MARKER, 30_000)
  await focusActiveTerminalInput(conidiaPage)
  await conidiaPage.keyboard.type('exit')
  await conidiaPage.keyboard.press('Enter')
  await waitForTerminalOutput(conidiaPage, GOLDEN_STUB_EXIT_MARKER, 30_000)

  const marker = `conidia-e2e-fresh-${Date.now()}`
  await focusActiveTerminalInput(conidiaPage)
  await conidiaPage.keyboard.type(`echo ${marker}`)
  await conidiaPage.keyboard.press('Enter')
  await expect
    .poll(async () => (await getTerminalContent(conidiaPage)).split(marker).length - 1, {
      message: 'marker should appear in both the echoed command and command output'
    })
    .toBeGreaterThanOrEqual(2)

  const begin = `conidia-cwd-begin-${Date.now()}`
  const end = `conidia-cwd-end-${Date.now()}`
  const normalizePath = (value: string): string => {
    const normalized = value.trim().replaceAll('\\', '/')
    const withoutTrailingSeparator =
      normalized.length > 1 ? normalized.replace(/\/+$/, '') : normalized
    return process.platform === 'win32'
      ? withoutTrailingSeparator.toLowerCase()
      : withoutTrailingSeparator
  }
  await focusActiveTerminalInput(conidiaPage)
  await conidiaPage.keyboard.type(`echo "${begin}$(pwd)${end}"`)
  await conidiaPage.keyboard.press('Enter')
  await expect
    .poll(
      async () => {
        const content = await getTerminalContent(conidiaPage)
        return [...content.matchAll(new RegExp(`${begin}(.*?)${end}`, 'gs'))].map((match) =>
          normalizePath(match[1].replace(/[\r\n]/g, ''))
        )
      },
      { message: 'fresh Home terminal should report exactly the home directory' }
    )
    .toContain(normalizePath(homePath))
}

test('fresh profile opens a live Home terminal @golden', async ({ electronApp, conidiaPage }) => {
  await waitForSessionReady(conidiaPage)
  const modal = conidiaPage.locator('[data-onboarding-modal]')
  const title = modal.getByRole('heading', { name: 'How do you want to work with agents?' })
  await expect(title).toBeVisible({ timeout: 30_000 })
  await expect(
    modal.getByText('Pick where new agents open.', {
      exact: true
    })
  ).toBeVisible()
  const chat = modal.getByRole('radio', { name: /^Chat\b/ })
  await expect(chat).toHaveAttribute('aria-checked', 'true')
  const surfaceBefore = await conidiaPage.evaluate(
    async () => (await window.api.settings.get()).agentDefaultSurface
  )
  await chooseOnboardingAgentSurface(conidiaPage)
  expect(
    await conidiaPage.evaluate(async () => (await window.api.settings.get()).agentDefaultSurface)
  ).toBe(surfaceBefore)
  await configureGoldenStubAgent(conidiaPage)
  await modal.getByRole('button', { name: /^Codex\b/ }).click()
  await completeOnboarding(conidiaPage)
  await assertLiveHomeTerminal(electronApp, conidiaPage)
})
