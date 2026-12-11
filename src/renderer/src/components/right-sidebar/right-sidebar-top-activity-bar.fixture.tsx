import { useState } from 'react'
import { Files, GitBranch, ListChecks, Lock, Plug, SquareStack } from 'lucide-react'
import { SidebarToggleIcon } from '@/components/icons/SidebarToggleIcon'
import { defineFixture } from '../../component-fixtures/component-fixture'
import type { ActiveRightSidebarTab } from '../../../../shared/ui-chrome/ui-chrome-types'
import type { CheckStatus } from '../../../../shared/github/pull-requests/pull-request-types'
import type { ActivityBarItem } from './activity-bar/activity-bar-buttons'
import { getTopActivityBarLayout } from './activity-bar/activity-bar-overflow'
import { useMeasuredWidth } from './layout/right-sidebar-measured-width'
import { RIGHT_SIDEBAR_TOP_ACTIVITY_STRIP_PADDING } from './layout/right-sidebar-titlebar-drag-regions'
import { RightSidebarTopActivityBar } from './activity-bar/right-sidebar-top-activity-bar'

// Measures its strip and opens the tab you pick, as the sidebar does, so More can be used.
function TopActivityBar({
  width,
  activeTab: initialTab,
  items,
  checksStatus = null
}: {
  width: number
  activeTab: ActiveRightSidebarTab
  items: ActivityBarItem[]
  checksStatus?: CheckStatus | null
}): React.JSX.Element {
  const [activeTab, setActiveTab] = useState(initialTab)
  const [stripWidth, setStripWidth] = useState<number | null>(null)
  const stripRef = useMeasuredWidth(setStripWidth)
  return (
    <div className="bg-sidebar text-foreground" style={{ width }}>
      <RightSidebarTopActivityBar
        hasDesktopWindowChrome={false}
        topActivityStripRef={stripRef}
        topActivityLayout={getTopActivityBarLayout(
          items,
          stripWidth,
          activeTab,
          RIGHT_SIDEBAR_TOP_ACTIVITY_STRIP_PADDING
        )}
        effectiveTab={activeTab}
        onSelectTab={setActiveTab}
        checksStatus={checksStatus}
        closeButton={
          <button type="button" className="sidebar-toggle mr-1" aria-label="Toggle right sidebar">
            <SidebarToggleIcon side="right" size={16} />
          </button>
        }
        activityBarPosition="top"
        onChangeActivityBarPosition={() => {}}
        arrangementItems={items}
      />
      <div className="h-6" />
    </div>
  )
}

async function openMore(frame: HTMLElement): Promise<void> {
  frame
    .querySelector('[data-slot="dropdown-menu-trigger"]')
    ?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  for (let tries = 0; tries < 60 && !document.querySelector('[role="menuitem"]'); tries++) {
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

// A repo's tabs in a bar too narrow for all of them: Checks moves under More, with its status.
const REPO_OVERFLOW_ITEMS: ActivityBarItem[] = [
  { id: 'explorer', icon: Files, title: 'Explorer', shortcut: '' },
  { id: 'source-control', icon: GitBranch, title: 'Source Control', shortcut: '' },
  { id: 'workspaces', icon: SquareStack, title: 'Workspaces', shortcut: '' },
  { id: 'vault', icon: Lock, title: 'Vault', shortcut: '' },
  { id: 'plugin:test:panel', pluginKey: 'test', title: 'Plugin', icon: Plug, shortcut: '' },
  { id: 'checks', icon: ListChecks, title: 'Checks', shortcut: '' }
]

export const checksOverflowPassingMenuOpen = defineFixture({
  width: 260,
  render: () => (
    <TopActivityBar
      width={220}
      activeTab="explorer"
      items={REPO_OVERFLOW_ITEMS}
      checksStatus="success"
    />
  ),
  interact: openMore
})

export const checksOverflowFailingMenuOpen = defineFixture({
  width: 260,
  render: () => (
    <TopActivityBar
      width={220}
      activeTab="explorer"
      items={REPO_OVERFLOW_ITEMS}
      checksStatus="failure"
    />
  ),
  interact: openMore
})
