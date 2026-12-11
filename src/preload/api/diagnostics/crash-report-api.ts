import type {
  CrashReportBreadcrumbData,
  CrashReportCopyDiagnosticsArgs,
  CrashReportCopyResult,
  CrashReportRecord,
  ReactErrorBoundaryReportArgs,
  ReactErrorBoundaryReportResult
} from '../../../shared/crash-reporting/crash-reporting'
import type { RendererHeapStatistics } from '../../../shared/crash-reporting/renderer-heap-statistics'
import type { RendererProcessMemory } from '../../../shared/crash-reporting/renderer-process-memory'

export type CrashReportsApi = {
  getLatestPending: () => Promise<CrashReportRecord | null>
  getLatestReport: () => Promise<CrashReportRecord | null>
  dismiss: (args: { reportId: string }) => Promise<CrashReportRecord | null>
  recordRendererError: (
    args: ReactErrorBoundaryReportArgs
  ) => Promise<ReactErrorBoundaryReportResult>
  recordBreadcrumb: (args: { name: string; data?: CrashReportBreadcrumbData }) => void
  /** Copies the report and opens a mail draft to support. */
  emailSupport: (args?: CrashReportCopyDiagnosticsArgs) => Promise<CrashReportCopyResult>
  copyLatestDiagnostics: (args?: CrashReportCopyDiagnosticsArgs) => Promise<CrashReportCopyResult>
  readHeapStatistics: () => RendererHeapStatistics | null
  readProcessMemory?: () => Promise<RendererProcessMemory | null>
}
