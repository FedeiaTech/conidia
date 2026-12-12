import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'

/** One id exports the file itself; several export a zip. */
export async function exportArtifacts(ids: string[]): Promise<void> {
  const result = await window.api.artifacts.export({ ids })
  if (!result.ok) {
    toast.error(translate('auto.components.artifacts.exportArtifacts.failed', 'Could not export'), {
      description: result.error
    })
    return
  }
  if (result.value.status === 'saved') {
    toast.success(
      translate('auto.components.artifacts.exportArtifacts.saved', 'Exported to {{value0}}', {
        value0: result.value.path
      })
    )
  }
}
