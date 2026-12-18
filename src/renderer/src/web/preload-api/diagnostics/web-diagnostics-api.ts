import type { PreloadApi } from '../../../../../preload/api-types'
import { translate } from '@/i18n/i18n'

// Why: the Artifacts library lives in the desktop app data folder.
function unavailableArtifactAction(): Promise<{ ok: false; error: string }> {
  return Promise.resolve({
    ok: false,
    error: translate('auto.web.web.preload.api.fb290366b2', 'Unavailable on web.')
  })
}

export function createWebDiagnosticsApi(): Partial<PreloadApi> {
  return {
    crashReports: {
      getLatestPending: () => Promise.resolve(null),
      dismiss: () => Promise.resolve(null),
      recordRendererError: () => Promise.resolve({ ok: true, report: null, deduped: true }),
      recordBreadcrumb: () => {},
      emailSupport: () =>
        Promise.resolve({
          ok: false,
          error: translate('auto.web.web.preload.api.fb290366b2', 'Unavailable on web.')
        }),
      copyLatestDiagnostics: () =>
        Promise.resolve({
          ok: false,
          error: translate('auto.web.web.preload.api.fb290366b2', 'Unavailable on web.')
        }),
      // Why: no Electron process on web; the caller falls back to performance.memory.
      readHeapStatistics: () => null
    },
    artifacts: {
      list: () => Promise.resolve([]),
      save: unavailableArtifactAction,
      saveContent: unavailableArtifactAction,
      rename: unavailableArtifactAction,
      setTags: unavailableArtifactAction,
      remove: unavailableArtifactAction,
      preview: unavailableArtifactAction,
      open: unavailableArtifactAction,
      reveal: unavailableArtifactAction,
      export: unavailableArtifactAction
    },
    updates: {
      install: () =>
        Promise.resolve({
          ok: false as const,
          error: translate('auto.web.web.preload.api.fb290366b2', 'Unavailable on web.')
        })
    },
    diagnostics: {
      readFrameWindowState: () => Promise.reject(new Error('No desktop window on web.'))
    }
  }
}
