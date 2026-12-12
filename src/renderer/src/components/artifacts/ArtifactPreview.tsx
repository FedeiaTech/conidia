import { useEffect, useState } from 'react'
import { CommentMarkdownAsync } from '@/components/comment-markdown/comment-markdown-lazy'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import type { ArtifactPreview as ArtifactPreviewContent } from '../../../../shared/artifacts/artifact-ipc'
import type { ArtifactRecord } from '../../../../shared/artifacts/artifact-types'

type PreviewState =
  | { status: 'loading' }
  | { status: 'ready'; preview: ArtifactPreviewContent }
  | { status: 'error'; error: string }

export function ArtifactPreview({ artifact }: { artifact: ArtifactRecord }): React.JSX.Element {
  const t = useTranslate()
  const [state, setState] = useState<PreviewState>({ status: 'loading' })

  useEffect(() => {
    let current = true
    setState({ status: 'loading' })
    void window.api.artifacts.preview({ id: artifact.id }).then((result) => {
      if (current) {
        setState(
          result.ok
            ? { status: 'ready', preview: result.value }
            : { status: 'error', error: result.error }
        )
      }
    })
    return () => {
      current = false
    }
  }, [artifact.id])

  if (state.status === 'loading') {
    return (
      <div className="flex flex-1 items-center justify-center py-10">
        <LoadingSpinner />
      </div>
    )
  }
  if (state.status === 'error') {
    return <p className="py-6 text-sm text-destructive">{state.error}</p>
  }
  const { preview } = state
  if (preview.kind === 'image') {
    return (
      <img
        src={preview.dataUrl}
        alt={artifact.name}
        className="max-h-[60vh] max-w-full self-start rounded-md border border-border object-contain"
      />
    )
  }
  if (preview.kind === 'external') {
    return (
      <p className="py-6 text-sm text-muted-foreground">
        {t(
          'auto.components.artifacts.ArtifactPreview.external',
          'No preview for this file type. Use Open to view it in its default app.'
        )}
      </p>
    )
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {preview.kind === 'markdown' ? (
        <CommentMarkdownAsync content={preview.text} variant="document" className="text-sm" />
      ) : (
        <pre className="scrollbar-sleek max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">
          {preview.text}
        </pre>
      )}
      {preview.truncated ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'auto.components.artifacts.ArtifactPreview.truncated',
            'Showing the first 512 KB. Open the file to see all of it.'
          )}
        </p>
      ) : null}
    </div>
  )
}
