import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { RailPage } from '@/components/rail-page/RailPage'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { OilLampIcon } from '@/components/icons/ConidiaIcons'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { ArtifactKind, ArtifactRecord } from '../../../../shared/artifacts/artifact-types'
import { ArtifactDetail } from './ArtifactDetail'
import { colonyOptions, filterArtifacts, type ArtifactFilterState } from './artifact-filters'
import { exportArtifacts } from './export-artifacts'

const KINDS: ArtifactKind[] = ['markdown', 'html', 'image', 'pdf', 'text', 'other']

export default function ArtifactsPage(): React.JSX.Element {
  const t = useTranslate()
  const [artifacts, setArtifacts] = useState<ArtifactRecord[] | null>(null)
  const [filters, setFilters] = useState<ArtifactFilterState>({
    query: '',
    colonyId: 'all',
    kind: 'all'
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())

  const reload = useCallback(async () => {
    setArtifacts(await window.api.artifacts.list())
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const visible = useMemo(() => filterArtifacts(artifacts ?? [], filters), [artifacts, filters])
  const colonies = useMemo(() => colonyOptions(artifacts ?? []), [artifacts])
  const selected = visible.find((artifact) => artifact.id === selectedId) ?? visible[0] ?? null

  const kindLabel = (kind: ArtifactKind): string =>
    ({
      markdown: t('auto.components.artifacts.ArtifactsPage.kindMarkdown', 'Markdown'),
      html: t('auto.components.artifacts.ArtifactsPage.kindHtml', 'HTML'),
      image: t('auto.components.artifacts.ArtifactsPage.kindImage', 'Image'),
      pdf: t('auto.components.artifacts.ArtifactsPage.kindPdf', 'PDF'),
      text: t('auto.components.artifacts.ArtifactsPage.kindText', 'Text'),
      other: t('auto.components.artifacts.ArtifactsPage.kindOther', 'Other')
    })[kind]

  const toggleChecked = (id: string, value: boolean): void => {
    setChecked((previous) => {
      const next = new Set(previous)
      if (value) {
        next.add(id)
      } else {
        next.delete(id)
      }
      return next
    })
  }

  const replace = (updated: ArtifactRecord): void =>
    setArtifacts((current) =>
      (current ?? []).map((artifact) => (artifact.id === updated.id ? updated : artifact))
    )

  const removeLocal = (id: string): void => {
    setArtifacts((current) => (current ?? []).filter((artifact) => artifact.id !== id))
    toggleChecked(id, false)
  }

  const isEmpty = artifacts !== null && artifacts.length === 0

  return (
    <RailPage as="main" tabIndex={-1} className="outline-none">
      <RailPageHeader
        title={t('auto.components.artifacts.ArtifactsPage.title', 'Artifacts')}
        count={artifacts?.length ?? null}
        actions={
          checked.size > 0 ? (
            <Button size="sm" variant="outline" onClick={() => void exportArtifacts([...checked])}>
              <Download />
              {t(
                'auto.components.artifacts.ArtifactsPage.exportSelected',
                'Export {{value0}} as zip',
                {
                  value0: checked.size
                }
              )}
            </Button>
          ) : null
        }
      />
      {isEmpty ? (
        <div className="flex min-h-72 flex-1 flex-col items-center justify-center gap-3 px-5 py-5 text-center">
          <OilLampIcon className="size-10 text-primary" strokeWidth={1.5} />
          <p className="max-w-sm text-sm text-muted-foreground">
            {t(
              'auto.components.artifacts.ArtifactsPage.empty',
              'Nothing saved yet. Right-click a file in a colony and choose Save to Artifacts. Saved copies stay here even after the colony is deleted.'
            )}
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
            <div className="relative min-w-48 flex-1">
              <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={filters.query}
                onChange={(event) => setFilters({ ...filters, query: event.target.value })}
                placeholder={t(
                  'auto.components.artifacts.ArtifactsPage.search',
                  'Search by name, colony, agent or tag'
                )}
                className="pl-8"
              />
            </div>
            <Select
              value={filters.colonyId}
              onValueChange={(colonyId) => setFilters({ ...filters, colonyId })}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t('auto.components.artifacts.ArtifactsPage.allColonies', 'All colonies')}
                </SelectItem>
                {colonies.map((colony) => (
                  <SelectItem key={colony.id} value={colony.id}>
                    {colony.name}
                  </SelectItem>
                ))}
                <SelectItem value="none">
                  {t('auto.components.artifacts.ArtifactDetail.noColony', 'No colony')}
                </SelectItem>
              </SelectContent>
            </Select>
            <Select
              value={filters.kind}
              onValueChange={(kind) =>
                setFilters({ ...filters, kind: kind as ArtifactFilterState['kind'] })
              }
            >
              <SelectTrigger className="w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {t('auto.components.artifacts.ArtifactsPage.allKinds', 'All types')}
                </SelectItem>
                {KINDS.map((kind) => (
                  <SelectItem key={kind} value={kind}>
                    {kindLabel(kind)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-h-0 flex-1">
            <ul className="scrollbar-sleek w-80 shrink-0 overflow-y-auto border-r border-border">
              {visible.map((artifact) => (
                <li key={artifact.id}>
                  <div
                    className={cn(
                      'flex items-start gap-2 px-4 py-2.5 hover:bg-accent/50',
                      selected?.id === artifact.id && 'bg-accent'
                    )}
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={checked.has(artifact.id)}
                      onCheckedChange={(value) => toggleChecked(artifact.id, value === true)}
                      aria-label={artifact.name}
                    />
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => setSelectedId(artifact.id)}
                    >
                      <span className="block truncate text-sm font-medium">{artifact.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[kindLabel(artifact.kind), artifact.colonyName, ...artifact.tags]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </div>
                </li>
              ))}
              {artifacts !== null && visible.length === 0 ? (
                <li className="px-4 py-6 text-sm text-muted-foreground">
                  {t(
                    'auto.components.artifacts.ArtifactsPage.noMatches',
                    'No artifacts match these filters.'
                  )}
                </li>
              ) : null}
            </ul>
            {selected ? (
              <ArtifactDetail artifact={selected} onChanged={replace} onRemoved={removeLocal} />
            ) : null}
          </div>
        </div>
      )}
    </RailPage>
  )
}
