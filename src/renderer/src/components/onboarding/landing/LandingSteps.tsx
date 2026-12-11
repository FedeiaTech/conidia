import { FolderPlus, GitBranchPlus, GitPullRequestArrow } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

/** Three animated cards that explain project, colony and review; each reveals in turn. */
export function LandingSteps(): React.JSX.Element {
  const t = useTranslate()
  const steps = [
    {
      Icon: FolderPlus,
      title: t('auto.components.Landing.stepProject', '1. Add a project'),
      body: t(
        'auto.components.Landing.stepProjectBody',
        'A project is a repository or folder you already work in.'
      )
    },
    {
      Icon: GitBranchPlus,
      title: t('auto.components.Landing.stepColony', '2. Grow a colony'),
      body: t(
        'auto.components.Landing.stepColonyBody',
        'A colony is a parallel copy of the project where one agent works on its own branch.'
      )
    },
    {
      Icon: GitPullRequestArrow,
      title: t('auto.components.Landing.stepReview', '3. Review what grew'),
      body: t(
        'auto.components.Landing.stepReviewBody',
        'Colonies that need you float to the top. Review the changes and merge what you like.'
      )
    }
  ]
  return (
    <section
      className="mt-4 w-full"
      aria-label={t('auto.components.Landing.howTitle', 'How Conidia works')}
    >
      <p className="mb-2 text-center text-2xs font-semibold uppercase tracking-[0.2em] text-primary/80">
        {t('auto.components.Landing.howTitle', 'How Conidia works')}
      </p>
      <div className="grid gap-2.5 sm:grid-cols-3">
        {steps.map(({ Icon, title, body }, index) => (
          <div
            key={title}
            className="conidia-landing-step rounded-2xl border border-border bg-card/70 p-3 text-left"
            style={{ animationDelay: `${300 + index * 220}ms` }}
          >
            <span className="conidia-landing-step-icon mb-2 flex size-8 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Icon className="size-4" />
            </span>
            <p className="text-xs font-semibold text-foreground">{title}</p>
            <p className="mt-1 text-2xs leading-snug text-muted-foreground">{body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}
