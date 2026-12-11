import { useCallback, useRef } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { CrashReportRecord } from '../../../../shared/crash-reporting/crash-reporting'

export const CRASH_REPORT_COPY_FAILURE_TOAST_ID = 'crash-report-copy-failure'

function showCopyFailure(description?: string): void {
  toast.error(
    translate(
      'auto.components.crash.report.copy.copyFailed',
      'Crash report details could not be copied.'
    ),
    {
      id: CRASH_REPORT_COPY_FAILURE_TOAST_ID,
      ...(description ? { description } : {}),
      duration: Infinity,
      dismissible: true
    }
  )
}

export function useCrashReportCopy(
  report: CrashReportRecord | null,
  notes: string
): { copy: () => Promise<boolean>; email: () => Promise<boolean> } {
  const reportId = report?.id ?? null
  const notesRef = useRef({ reportId, value: notes })
  // Toasts outlive their render; track current notes under the report they belong to.
  if (notesRef.current.reportId === reportId) {
    notesRef.current.value = notes
  } else {
    notesRef.current = { reportId, value: notes }
  }
  const reportNotes = notesRef.current

  const run = useCallback(
    async (action: 'copyLatestDiagnostics' | 'emailSupport'): Promise<boolean> => {
      try {
        const result = await window.api.crashReports[action]({
          ...(report ? { reportId: report.id } : {}),
          notes: reportNotes.value
        })
        if (!result.ok) {
          showCopyFailure(result.error)
          return false
        }
        toast.dismiss(CRASH_REPORT_COPY_FAILURE_TOAST_ID)
        toast.success(
          action === 'emailSupport'
            ? translate(
                'crashReport.emailReady',
                'Crash report copied. Paste it into the email to support.'
              )
            : translate(
                'auto.components.crash.report.CrashReportDialog.8b8473c544',
                'Crash report copied.'
              )
        )
        return true
      } catch (error) {
        console.error('Failed to copy crash report details:', error)
        // Show a sticky notice without raw IPC details.
        showCopyFailure()
        return false
      }
    },
    [report, reportNotes]
  )
  const copy = useCallback(() => run('copyLatestDiagnostics'), [run])
  const email = useCallback(() => run('emailSupport'), [run])
  return { copy, email }
}
