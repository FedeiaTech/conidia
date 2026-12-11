import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { renderBannerAscii } from './banner-ascii-font'
import './sidebar-banner.css'

export function SidebarBanner(): React.JSX.Element | null {
  const enabled = useAppStore((s) => s.settings?.bannerEnabled)
  const text = useAppStore((s) => s.settings?.bannerText) ?? ''
  const subtitle = useAppStore((s) => s.settings?.bannerSubtitle) ?? ''
  const style = useAppStore((s) => s.settings?.bannerStyle) ?? 'bio'
  const animation = useAppStore((s) => s.settings?.bannerAnimation) ?? 'glow'
  const art = useMemo(
    () => (style === 'clean' || style === 'bio' ? null : renderBannerAscii(text)),
    [style, text]
  )
  const artStyle: React.CSSProperties & { '--banner-columns'?: number } = {
    '--banner-columns': art?.columns
  }

  // Only the program's own name carries the drifting spore.
  const isProgramName = text.trim().toLowerCase() === 'conidia'

  if (!enabled || (text.length === 0 && subtitle.length === 0)) {
    return null
  }

  return (
    <div
      data-sidebar-banner=""
      data-banner-style={style}
      data-banner-animation={animation}
      role="img"
      aria-label={[text, subtitle].filter(Boolean).join(' - ')}
    >
      {art ? (
        <pre data-sidebar-banner-art="" aria-hidden="true" style={artStyle}>
          {art.lines.join('\n')}
        </pre>
      ) : (
        text.length > 0 && (
          <div data-sidebar-banner-title="" aria-hidden="true">
            {text}
          </div>
        )
      )}
      {isProgramName && style === 'bio' && <span data-sidebar-banner-spore="" aria-hidden="true" />}
      {subtitle.length > 0 && (
        <div data-sidebar-banner-subtitle="" aria-hidden="true">
          {subtitle}
        </div>
      )}
    </div>
  )
}
