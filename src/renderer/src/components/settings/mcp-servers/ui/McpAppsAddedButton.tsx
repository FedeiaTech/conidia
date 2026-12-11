import React from 'react'
import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

const FACES = 3

/** "N added" with the first three logos; the catalog header's toggle for what is already added. */
export function McpAppsAddedButton({
  faces,
  pressed,
  onToggle
}: {
  faces: readonly { key: string; logo: React.ReactNode }[]
  pressed: boolean
  onToggle: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  if (faces.length === 0) {
    return null
  }
  const extra = faces.length - FACES
  return (
    <Button
      variant={pressed ? 'default' : 'ghost'}
      size="pill"
      aria-pressed={pressed}
      onClick={onToggle}
      className="h-7.5"
    >
      <span aria-hidden className="flex">
        {faces.slice(0, FACES).map((face) => (
          <span
            key={face.key}
            className="relative -ml-1.25 rounded ring-2 ring-dialog-surface first:ml-0 after:pointer-events-none after:absolute after:inset-0 after:rounded after:ring-1 after:ring-border after:ring-inset"
          >
            {face.logo}
          </span>
        ))}
        {extra > 0 ? (
          <span className="relative -ml-1.25 flex size-5 items-center justify-center rounded border border-border bg-muted text-3xs font-medium text-foreground tabular-nums ring-2 ring-dialog-surface">
            +{extra}
          </span>
        ) : null}
      </span>
      {t('settings.mcpServers.addedCount', '{{count}} added', { count: faces.length })}
      <ChevronRight className="size-3.5" />
    </Button>
  )
}
