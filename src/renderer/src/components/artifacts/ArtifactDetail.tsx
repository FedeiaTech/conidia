import { useEffect, useState } from 'react'
import { Download, ExternalLink, FolderOpen, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import type { ArtifactRecord } from '../../../../shared/artifacts/artifact-types'
import type { ArtifactResult } from '../../../../shared/artifacts/artifact-ipc'
import { ArtifactPreview } from './ArtifactPreview'
import { formatArtifactSize } from './artifact-filters'
import { exportArtifacts } from './export-artifacts'

type ArtifactDetailProps = {
  artifact: ArtifactRecord
  onChanged: (artifact: ArtifactRecord) => void
  onRemoved: (id: string) => void
}

function reportFailure<T>(result: ArtifactResult<T>): result is { ok: false; error: string } {
  if (!result.ok) {
    toast.error(result.error)
  }
  return !result.ok
}

export function ArtifactDetail({
  artifact,
  onChanged,
  onRemoved
}: ArtifactDetailProps): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(artifact.name)
  const [tags, setTags] = useState(artifact.tags.join(', '))
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  useEffect(() => {
    setName(artifact.name)
    setTags(artifact.tags.join(', '))
    setConfirmingDelete(false)
  }, [artifact.id, artifact.name, artifact.tags])

  const commitName = async (): Promise<void> => {
    if (name.trim() === artifact.name) {
      return
    }
    const result = await window.api.artifacts.rename({ id: artifact.id, name })
    if (reportFailure(result)) {
      setName(artifact.name)
      return
    }
    onChanged(result.value)
  }

  const commitTags = async (): Promise<void> => {
    const result = await window.api.artifacts.setTags({ id: artifact.id, tags: tags.split(',') })
    if (!reportFailure(result)) {
      onChanged(result.value)
    }
  }

  const remove = async (): Promise<void> => {
    const result = await window.api.artifacts.remove({ id: artifact.id })
    if (!reportFailure(result)) {
      onRemoved(artifact.id)
    }
  }

  const colony =
    artifact.colonyName ?? t('auto.components.artifacts.ArtifactDetail.noColony', 'No colony')

  return (
    <section className="scrollbar-sleek flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-5">
      <Input
        value={name}
        aria-label={t('auto.components.artifacts.ArtifactDetail.nameLabel', 'Name')}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => void commitName()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
        className="text-base font-semibold"
      />
      <p className="text-xs text-muted-foreground">
        {[
          colony,
          artifact.agent,
          new Date(artifact.savedAt).toLocaleString(),
          formatArtifactSize(artifact.sizeBytes)
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <Input
        value={tags}
        placeholder={t(
          'auto.components.artifacts.ArtifactDetail.tagsPlaceholder',
          'Tags, separated by commas'
        )}
        aria-label={t('auto.components.artifacts.ArtifactDetail.tagsLabel', 'Tags')}
        onChange={(event) => setTags(event.target.value)}
        onBlur={() => void commitTags()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          }
        }}
      />
      <div className="flex flex-wrap gap-2">
        {artifact.kind !== 'other' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void window.api.artifacts.open({ id: artifact.id }).then(reportFailure)}
          >
            <ExternalLink />
            {t('auto.components.artifacts.ArtifactDetail.open', 'Open')}
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          onClick={() => void window.api.artifacts.reveal({ id: artifact.id }).then(reportFailure)}
        >
          <FolderOpen />
          {t('auto.components.artifacts.ArtifactDetail.reveal', 'Show in folder')}
        </Button>
        <Button variant="outline" size="sm" onClick={() => void exportArtifacts([artifact.id])}>
          <Download />
          {t('auto.components.artifacts.ArtifactDetail.export', 'Export')}
        </Button>
        {confirmingDelete ? (
          <>
            <Button variant="destructive" size="sm" onClick={() => void remove()}>
              <Trash2 />
              {t('auto.components.artifacts.ArtifactDetail.confirmDelete', 'Delete for good')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmingDelete(false)}>
              {t('auto.components.artifacts.ArtifactDetail.cancel', 'Cancel')}
            </Button>
          </>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => setConfirmingDelete(true)}>
            <Trash2 />
            {t('auto.components.artifacts.ArtifactDetail.delete', 'Delete')}
          </Button>
        )}
      </div>
      <ArtifactPreview artifact={artifact} />
    </section>
  )
}
