import { Info, Monitor, Server, ServerOff, Star, Trash2, Waypoints } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { DropdownMenuItem, DropdownMenuSeparator } from '../../../ui/dropdown-menu'

type RuntimeServerRowMenuProps = {
  showConnect: boolean
  showDisconnect: boolean
  showMakeDefault: boolean
  showMakeLocalDefault?: boolean
  /** null hides the item; otherwise whether the route is already linked. */
  sshAccessLinked: boolean | null
  detailsExpanded: boolean
  actionBusy: boolean
  isBusy: boolean
  connectDisabled: boolean
  /** Managed-server lifecycle items, placed between setup and removal. */
  managedItems?: React.ReactNode
  onConnect: () => void
  onDisconnect: () => void
  onMakeDefault: () => void
  onMakeLocalDefault?: () => void
  onSshAccess: () => void
  onToggleDetails: () => void
  onRemove: () => void
}

export function RuntimeServerRowMenuItems({
  showConnect,
  showDisconnect,
  showMakeDefault,
  showMakeLocalDefault = false,
  sshAccessLinked,
  detailsExpanded,
  actionBusy,
  isBusy,
  connectDisabled,
  managedItems,
  onConnect,
  onDisconnect,
  onMakeDefault,
  onMakeLocalDefault,
  onSshAccess,
  onToggleDetails,
  onRemove
}: RuntimeServerRowMenuProps): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      {showDisconnect ? (
        <DropdownMenuItem disabled={actionBusy} onSelect={onDisconnect}>
          <ServerOff />
          {t('auto.components.settings.RuntimeEnvironmentsPane.disconnect', 'Disconnect')}
        </DropdownMenuItem>
      ) : null}
      {showConnect ? (
        <DropdownMenuItem disabled={actionBusy || connectDisabled} onSelect={onConnect}>
          <Server />
          {t('auto.components.settings.RuntimeEnvironmentsPane.connect', 'Connect')}
        </DropdownMenuItem>
      ) : null}
      {showMakeDefault ? (
        <DropdownMenuItem disabled={isBusy} onSelect={onMakeDefault}>
          <Star />
          {t('auto.components.settings.serverList.makeDefault', 'Open new projects here')}
        </DropdownMenuItem>
      ) : null}
      {showMakeLocalDefault ? (
        <DropdownMenuItem disabled={isBusy} onSelect={onMakeLocalDefault}>
          <Monitor />
          {t(
            'auto.components.settings.serverList.makeLocalDefault',
            'Open new projects on this computer'
          )}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuSeparator />
      {sshAccessLinked !== null ? (
        <DropdownMenuItem onSelect={onSshAccess}>
          <Waypoints />
          {sshAccessLinked
            ? t('auto.components.settings.serverList.sshAccessLinked', 'SSH route…')
            : t('auto.components.settings.serverList.sshAccess', 'Connect through SSH…')}
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem onSelect={onToggleDetails}>
        <Info />
        {detailsExpanded
          ? t('auto.components.settings.serverList.hideDetails', 'Hide details')
          : t('auto.components.settings.serverList.details', 'Details')}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {managedItems}
      <DropdownMenuItem variant="destructive" disabled={isBusy} onSelect={onRemove}>
        <Trash2 />
        {t('auto.components.settings.serverList.remove', 'Remove…')}
      </DropdownMenuItem>
    </>
  )
}
