import { useTranslate } from '@/i18n/use-translate'
import { RuntimeAddServerMenu } from '../runtime-add-server-menu'

/** The Servers caption, with Add server on the row's right edge. */
export function RuntimeServerListHeader(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex min-h-6 scroll-mt-8 items-center justify-between gap-2 border-x border-transparent px-4">
      <span className="min-w-0 shrink-0 truncate text-xs font-medium text-muted-foreground">
        {t('auto.components.settings.serverList.serversCaption', 'Servers')}
      </span>
      <RuntimeAddServerMenu />
    </div>
  )
}
