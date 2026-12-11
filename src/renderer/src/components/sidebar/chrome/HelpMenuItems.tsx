import React from 'react'
import { Keyboard, RotateCw } from 'lucide-react'
import logo from '../../../../../../resources/logo.svg'
import { useAppStore } from '@/store/index'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { SetupGuideProgressRing } from '../../setup-guide/SetupGuideProgressRing'
import { useTranslate } from '@/i18n/use-translate'
import type { SetupMilestones } from './help-menu-controller'

/** Help's Milestones row (opens the setup guide). `badge` shows done/total as text (the rail's account menu). */
export function MilestonesMenuItemContent({
  milestones,
  progress = 'ring'
}: {
  milestones: SetupMilestones
  progress?: 'ring' | 'badge'
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuItem
      onSelect={() =>
        useAppStore.getState().openModal('setup-guide', { telemetrySource: 'help_menu' })
      }
    >
      <img src={logo} alt="" aria-hidden="true" className="size-3.5 object-contain" />
      {t('auto.components.sidebar.SidebarSettingsHelpMenu.f8a2c91d4e', 'Milestones')}
      {progress === 'badge' ? (
        <span className="ml-auto rounded-full bg-muted px-1.5 text-[10px] leading-4 text-muted-foreground tabular-nums">
          {milestones.done}/{milestones.total}
        </span>
      ) : (
        <SetupGuideProgressRing
          done={milestones.done}
          total={milestones.total}
          sizeClassName="size-4"
          className="ml-auto"
        />
      )}
    </DropdownMenuItem>
  )
}

export function HelpMenuItems({
  isRestartingConidia,
  onRestartConidia
}: {
  isRestartingConidia: boolean
  onRestartConidia: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const openSettingsPage = useAppStore((s) => s.openSettingsPage)
  const openSettingsTarget = useAppStore((s) => s.openSettingsTarget)

  const openShortcutsSettings = (): void => {
    openSettingsTarget({ pane: 'shortcuts', repoId: null })
    openSettingsPage()
  }

  return (
    <>
      <DropdownMenuItem onSelect={openShortcutsSettings}>
        <Keyboard className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.e565171a7c', 'Keyboard Shortcuts')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onSelect={onRestartConidia} disabled={isRestartingConidia}>
        <RotateCw className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.ad3d3ed7f1', 'Restart Conidia')}
      </DropdownMenuItem>
    </>
  )
}
