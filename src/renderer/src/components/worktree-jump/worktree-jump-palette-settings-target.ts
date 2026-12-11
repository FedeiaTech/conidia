import type { SettingsNavTarget } from '@/components/settings/navigation/settings-navigation-types'

/** The Settings pane (and repo) a palette settings result opens. */
export function getSettingsTargetFromSectionId(sectionId: string): {
  pane: SettingsNavTarget
  repoId: string | null
  sectionId?: string
} {
  if (sectionId.startsWith('repo-')) {
    return { pane: 'repo', repoId: sectionId.slice('repo-'.length) }
  }
  const pane = sectionId as SettingsNavTarget
  return { pane, repoId: null }
}
