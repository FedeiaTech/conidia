import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export type CopyConidiaIdMenuItemCopy = {
  label: string
  tooltip: string
  copied: string
  failed: string
}

// Module level: React Compiler can't lower try/catch/finally inside a component.
async function copyConidiaId(
  resolveConidiaSessionId: () => Promise<string | null>,
  copy: CopyConidiaIdMenuItemCopy,
  onSettled: (() => void) | undefined
): Promise<void> {
  try {
    const conidiaSessionId = await resolveConidiaSessionId()
    if (conidiaSessionId) {
      await window.api.ui.writeClipboardText(conidiaSessionId)
      toast.success(copy.copied)
    } else {
      toast.error(copy.failed)
    }
  } catch {
    toast.error(copy.failed)
  } finally {
    onSettled?.()
  }
}

/** Copies a Conidia id the host resolves at click, `conidia_session_id:<id>`; null resolves as a failure. */
export function CopyConidiaIdMenuItem({
  resolveConidiaSessionId,
  copy,
  onSettled
}: {
  resolveConidiaSessionId: () => Promise<string | null>
  copy: CopyConidiaIdMenuItemCopy
  onSettled?: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <DropdownMenuItem onSelect={() => void copyConidiaId(resolveConidiaSessionId, copy, onSettled)}>
          <Copy />
          {copy.label}
        </DropdownMenuItem>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8} className="max-w-[220px]">
        {copy.tooltip}
      </TooltipContent>
    </Tooltip>
  )
}

/** Copies the chat's Conidia session ID from the host: `conidia_session_id:<root>`, which `/clear` keeps. */
export function NativeChatCopyConidiaSessionIdMenuItem({
  resolveConidiaSessionId
}: {
  resolveConidiaSessionId: () => Promise<string | null>
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <CopyConidiaIdMenuItem
      resolveConidiaSessionId={resolveConidiaSessionId}
      copy={{
        label: t('components.native-chat.contextMenu.copyConidiaSessionId', 'Copy Conidia Session ID'),
        tooltip: t(
          'components.native-chat.contextMenu.conidiaSessionIdTooltip',
          "Conidia's ID for this chat, separate from the agent CLI's own session ID. Agents use it to refer to each other through Conidia."
        ),
        copied: t(
          'components.native-chat.contextMenu.conidiaSessionIdCopied',
          'Conidia session ID copied'
        ),
        failed: t(
          'components.native-chat.contextMenu.conidiaSessionIdCopyFailed',
          'Unable to copy Conidia session ID'
        )
      }}
    />
  )
}
