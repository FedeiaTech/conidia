import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  normalizeWorkspaceLayout,
  type WorkspaceLayoutId
} from '../../../../../shared/settings/workspace-layout'
import { useTranslate } from '@/i18n/use-translate'
import { SettingsRow, SettingsSegmentedControl } from '../form-controls/SettingsFormControls'

/** Canvas: spaced cards. Cockpit: navigation bar on top. Dock: floating bar at the bottom. */
export function WorkspaceLayoutSetting({
  settings,
  updateSettings
}: {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void
}): React.JSX.Element {
  const t = useTranslate()
  const title = t('settings.appearance.windowLayout.title', 'Window layout')
  const options: { value: WorkspaceLayoutId; label: string }[] = [
    { value: 'canvas', label: t('settings.appearance.windowLayout.canvas', 'Canvas') },
    { value: 'cockpit', label: t('settings.appearance.windowLayout.cockpit', 'Cockpit') },
    { value: 'dock', label: t('settings.appearance.windowLayout.dock', 'Dock') },
    { value: 'classic', label: t('settings.appearance.windowLayout.classic', 'Classic') }
  ]
  return (
    <SettingsRow
      alignTop
      label={title}
      description={t(
        'settings.appearance.windowLayout.description',
        'Canvas spaces every panel as a card, Cockpit puts navigation on top, Dock floats it at the bottom. Classic keeps the original sidebar.'
      )}
      control={
        <SettingsSegmentedControl<WorkspaceLayoutId>
          size="sm"
          value={normalizeWorkspaceLayout(settings.workspaceLayout)}
          // A new layout picks its own default side for the workspace list.
          onChange={(workspaceLayout) =>
            updateSettings({
              workspaceLayout,
              workspaceDockSide: undefined,
              rightSidebarDockSide: undefined,
              rightSidebarDockInner: undefined
            })
          }
          ariaLabel={title}
          options={options}
        />
      }
    />
  )
}
