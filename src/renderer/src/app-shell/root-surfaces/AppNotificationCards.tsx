import { Suspense, type JSX } from 'react'
import type { TopLevelView } from '../../../../shared/ui-chrome/ui-chrome-types'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { CodexSharedSettingsNoticeCard } from '../../components/terminal-pane/provider-notices/codex-settings/CodexSharedSettingsNoticeCard'
import { NotificationCardStack } from '../../components/notifications/NotificationCardStack'
import { AGENT_HOOK_CONSENT_ACTIVE } from '../../../../shared/agent-hook-listener/configuration/agent-hook-consent'
import { AgentHookConsentCard } from '../../components/agent-hook-consent/AgentHookConsentCard'
import { WorkspaceCleanupRunCard } from '../../components/workspace-cleanup/removal/run/WorkspaceCleanupRunCard'
import { OverlayBoundary } from './app-root-surface-boundaries'

const AgentCliUpdateCard = lazy(() =>
  import('../../components/agent-cli-update/AgentCliUpdateCard').then((module) => ({
    default: module.AgentCliUpdateCard
  }))
)

// Temporarily disabled while fixing a bug where the card can stay stuck open.
const AGENT_CLI_UPDATE_CARD_ENABLED = false

/** The bottom-right notification stack and every card that shares it. */
export function AppNotificationCards({ activeView }: { activeView: TopLevelView }): JSX.Element {
  return (
    <NotificationCardStack>
      {AGENT_CLI_UPDATE_CARD_ENABLED ? (
        <Suspense fallback={null}>
          <OverlayBoundary boundaryId="overlay.agent-cli-update-card" resetKey={activeView}>
            <AgentCliUpdateCard />
          </OverlayBoundary>
        </Suspense>
      ) : null}
      <OverlayBoundary boundaryId="overlay.workspace-cleanup-run" resetKey={activeView}>
        <WorkspaceCleanupRunCard />
      </OverlayBoundary>
      {AGENT_HOOK_CONSENT_ACTIVE ? (
        <OverlayBoundary boundaryId="overlay.agent-hook-consent" resetKey={activeView}>
          <AgentHookConsentCard />
        </OverlayBoundary>
      ) : null}
      <OverlayBoundary boundaryId="overlay.codex-shared-settings-notice" resetKey={activeView}>
        <CodexSharedSettingsNoticeCard />
      </OverlayBoundary>
    </NotificationCardStack>
  )
}
