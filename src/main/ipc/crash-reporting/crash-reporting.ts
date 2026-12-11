import os from 'node:os'
import { app, clipboard, ipcMain, shell } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { getCanonicalUserDataPath } from '../../persistence/loading-store/user-data-path'
import { nativeHangCaptureDirectory } from '../../hang-watchdog/native-hang-capture-store'
import { createPreviousNativeHangReport } from '../../hang-watchdog/previous-native-hang-report'
import { unrecoveredStallImportSettled } from '../../hang-watchdog/previous-unrecovered-stall-import'
import {
  type CrashReportCopyDiagnosticsArgs,
  type CrashReportCopyResult,
  formatCrashReportText,
  formatUncapturedCrashReportText
} from '../../../shared/crash-reporting/crash-reporting'
import type { CrashReportStore } from '../../crash-reporting/reports/crash-report-store'
import { rendererCrashBreadcrumbOrigin } from '../../../shared/crash-reporting/crash-breadcrumb-origin'
import {
  assertClipboardTextWriteWithinLimit,
  isClipboardTextWriteTooLargeError
} from '../../../shared/clipboard/clipboard-text'
import { recordRendererErrorReport } from './crash-reporting-renderer-error-report'
import { recordRendererBreadcrumbFromRenderer } from './crash-reporting-renderer-breadcrumbs'
import {
  getLatestPendingReport,
  getLatestSendableReport,
  getRequestedCrashReport
} from './crash-reporting-sendable-reports'
import { SUPPORT_EMAIL } from '../../../shared/support-email'

function formatUncapturedReport(notes: string | undefined): string {
  return formatUncapturedCrashReportText(
    {
      createdAt: new Date().toISOString(),
      appVersion: app.getVersion(),
      platform: os.platform(),
      osRelease: os.release(),
      arch: os.arch(),
      electronVersion: process.versions.electron ?? 'unknown',
      chromeVersion: process.versions.chrome ?? 'unknown'
    },
    notes
  )
}

async function copyCrashReport(
  store: CrashReportStore,
  args: CrashReportCopyDiagnosticsArgs | undefined
): Promise<CrashReportCopyResult> {
  const report = await getRequestedCrashReport(store, args)
  const text = report
    ? formatCrashReportText(report, args?.notes)
    : formatUncapturedReport(args?.notes)
  try {
    await clipboard.writeText(assertClipboardTextWriteWithinLimit(text))
  } catch (error) {
    if (isClipboardTextWriteTooLargeError(error)) {
      return { ok: false, error: 'Crash diagnostics are too large to copy safely.' }
    }
    throw error
  }
  return { ok: true }
}

export function registerCrashReportingHandlers(
  store: CrashReportStore,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const directory = nativeHangCaptureDirectory(getCanonicalUserDataPath())
  const previousHang =
    process.platform === 'darwin'
      ? createPreviousNativeHangReport({
          store,
          directory,
          processStartedAt: Date.now() - process.uptime() * 1000
        })
      : null
  if (ipc === ipcMain) {
    for (const channel of [
      'crashReports:getLatestPending',
      'crashReports:getLatestReport',
      'crashReports:dismiss',
      'crashReports:copyLatestDiagnostics',
      'crashReports:recordRendererError',
      'crashReports:emailSupport'
    ]) {
      ipcMain.removeHandler(channel)
    }
    ipcMain.removeAllListeners('crashReports:recordBreadcrumb')
    ipcMain.on(
      'crashReports:recordBreadcrumb',
      (event, args?: { name?: unknown; data?: unknown }) => {
        const sender = event?.sender
        const origin =
          typeof sender?.id === 'number' ? rendererCrashBreadcrumbOrigin(sender.id) : undefined
        recordRendererBreadcrumbFromRenderer(args, origin)
      }
    )
  }

  ipc.handle('crashReports:getLatestPending', () => getLatestPendingReport(store))

  ipc.handle('crashReports:getLatestReport', async () => {
    // Every platform with the watchdog files the startup stall import; wait so Help never races it.
    await unrecoveredStallImportSettled()
    await previousHang?.ensureImported()
    return getLatestSendableReport(store)
  })

  ipc.handle('crashReports:dismiss', (_event, args: { reportId: string }) =>
    store.dismiss(args.reportId)
  )

  ipc.handle(
    'crashReports:copyLatestDiagnostics',
    (_event, args?: CrashReportCopyDiagnosticsArgs) => copyCrashReport(store, args)
  )

  ipc.handle('crashReports:emailSupport', async (_event, args?: CrashReportCopyDiagnosticsArgs) => {
    // Mail links cannot carry a report this long; the user pastes it from the clipboard.
    const result = await copyCrashReport(store, args)
    if (result.ok) {
      const subject = encodeURIComponent(`Conidia ${app.getVersion()} crash report`)
      await shell.openExternal(`mailto:${SUPPORT_EMAIL}?subject=${subject}`)
    }
    return result
  })

  ipc.handle('crashReports:recordRendererError', async (event, args: unknown) => {
    try {
      return await recordRendererErrorReport(store, args, event?.sender?.id)
    } catch (error) {
      console.error('[crash-reporting] Failed to record renderer error report:', error)
      return { ok: false, error: 'Failed to record renderer error report.' }
    }
  })
}
