import React, { useState } from 'react'
import { toast } from 'sonner'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'

const LazyHelpMenuItems = lazyWithRetry(
  () => import('./HelpMenuItems').then((module) => ({ default: module.HelpMenuItems })),
  { reloadKey: 'help-menu-items' }
)

const LazyMilestonesMenuItem = lazyWithRetry(
  () => import('./HelpMenuItems').then((module) => ({ default: module.MilestonesMenuItemContent })),
  { reloadKey: 'milestones-menu-item' }
)

export type SetupMilestones = { done: number; total: number }

/** Help's Milestones row (opens the setup guide). `badge` shows done/total as text (the rail's account menu). */
export function MilestonesMenuItem({
  milestones,
  progress = 'ring'
}: {
  milestones: SetupMilestones
  progress?: 'ring' | 'badge'
}): React.JSX.Element {
  return (
    <React.Suspense fallback={null}>
      <LazyMilestonesMenuItem milestones={milestones} progress={progress} />
    </React.Suspense>
  )
}

/** Help's menu rows, so the same Help can open from its own button or as a More submenu. */
export type HelpMenuController = {
  items: React.ReactNode
}

export function useHelpMenuController(): HelpMenuController {
  const t = useTranslate()
  const [isRestartingConidia, setIsRestartingConidia] = useState(false)
  const mountedRef = useMountedRef()

  // Owned here, not by the menu items: selecting Restart closes the menu and unmounts the items,
  // so a failure handled there would never clear isRestartingConidia or show the error.
  const handleRestartConidia = (): void => {
    if (isRestartingConidia) {
      return
    }
    setIsRestartingConidia(true)
    toast.info(
      t('auto.components.sidebar.SidebarSettingsHelpMenu.5161eef55d', 'Restarting Conidia…')
    )
    void window.api.app.restart().catch((error) => {
      if (mountedRef.current) {
        setIsRestartingConidia(false)
        toast.error(
          t(
            'auto.components.sidebar.SidebarSettingsHelpMenu.4e8f5710d3',
            "Couldn't restart Conidia."
          ),
          { description: error instanceof Error ? error.message : undefined }
        )
      }
    })
  }

  return {
    items: (
      <React.Suspense fallback={null}>
        <LazyHelpMenuItems
          isRestartingConidia={isRestartingConidia}
          onRestartConidia={handleRestartConidia}
        />
      </React.Suspense>
    )
  }
}
