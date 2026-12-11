import { RailPage } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { OilLampIcon } from '@/components/icons/ConidiaIcons'
import { useTranslate } from '@/i18n/use-translate'

/** Placeholder for a page whose backing service is not available yet. */
export default function ArtifactsPage(): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPage as="main" tabIndex={-1} className="outline-none">
      <RailPageHeader title={t('auto.components.artifacts.ArtifactsPage.title', 'Artifacts')} />
      <div className="flex min-h-72 flex-1 flex-col items-center justify-center gap-3 px-5 py-5 text-center md:px-8">
        <OilLampIcon className="size-10 text-primary" strokeWidth={1.5} />
        <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-2xs font-semibold uppercase tracking-[0.18em] text-primary">
          {t('auto.components.artifacts.ArtifactsComingSoon.badge', 'Coming soon')}
        </span>
        <p className="max-w-sm text-sm text-muted-foreground">
          {t(
            'auto.components.artifacts.ArtifactsComingSoon.body',
            'Artifacts will let you keep and share what your colonies produce. We are still lighting this lamp.'
          )}
        </p>
      </div>
    </RailPage>
  )
}
