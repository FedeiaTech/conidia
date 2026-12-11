import { useMemo } from 'react'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { SquareTerminal } from 'lucide-react'
import { AgentTypeIcon } from '@/components/agent/icons/agent-type-icon'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import type { NativeChatMessage } from '../../../../../../shared/native-chat/native-chat-types'
import {
  agentMessageSendersShown,
  type AgentMessageSource
} from '../../../../../../shared/agent-session/journal/agent-session-message-source'
import {
  agentMessageHeading,
  agentMessagePrimarySender,
  agentMessageCanCopy,
  agentMessageWaitingQueuedId,
  agentMessageHeadingNamesRecipient,
  agentMessageSenderIsSelfNamed,
  type AgentMessageHeading
} from '../../../../../../shared/agent-session/view/messages/agent-message-presentation'
import {
  foldedMailCard,
  foldedMailSenderLabel
} from '../../../../../../shared/agent-session/view/messages/folded-mail-card'
import { agentMessageTranscriptText } from '../../../../../../shared/agent-session/view/messages/agent-message-display-text'
import { agentMessagePreviewLine } from '../../../../../../shared/agent-session/view/messages/agent-message-preview-line'
import { agentMessageSessionWorker } from '../../../../../../shared/agent-session/view/messages/agent-message-dispatch'
import {
  senderActivityBadge,
  sessionWorkerActivityBadge
} from '../../../../../../shared/orchestration/workers/worker-activity-badge'
import { NativeChatAgentMessageSenderNames } from '../agent-senders/NativeChatAgentMessageSenders'
import { useAgentMessageSenderView } from '../agent-senders/native-chat-agent-message-sender-view'
import { useAgentMessageSenderName } from '../agent-senders/native-chat-agent-message-sender-label'
import { useNativeChatVisualOwner } from '../../media/visuals/native-chat-visual-owner'
import { useNativeChatWorkers } from '../../native-chat-workers-context'
import { NativeChatMarkdown } from '../../markdown/NativeChatMarkdown'
import { NativeChatTextAttachments } from '../../media/text/NativeChatTextAttachments'
import { NativeChatCodeBlock } from '../../markdown/code/NativeChatCodeBlock'
import { NativeChatMessageTimestamp } from './NativeChatMessageTimestamp'
import { NativeChatImageAttachments } from '../../media/images/NativeChatImageAttachments'
import { NativeChatAgentMessageRow } from './NativeChatAgentMessageRow'
import { NativeChatFoldedMailCard } from './NativeChatFoldedMailCard'
import {
  agentMessageRowLead,
  agentMessageRowFallback,
  agentMessageRowRecipientName
} from './agent-message-row-lead'
import { NativeChatWaitingAgentMailActions } from '../../queue/NativeChatWaitingAgentMailActions'

/** The one word drawn before the name for a start, a hand-off or a task; a plain message draws none. */
function kindWord(heading: AgentMessageHeading, t: Translate): string | null {
  switch (heading) {
    case 'started':
    case 'started-agent':
      return t('components.native-chat.agentMessage.kind.started', 'Started')
    case 'reopened-worker':
      return t('components.native-chat.agentMessage.kind.reopened', 'Reopened')
    case 'followed-up-worker':
      return t('components.native-chat.agentMessage.kind.followedUp', 'Follow-up')
    case 'handed-off':
      return t('components.native-chat.agentMessage.kind.handedOff', 'Handed off')
    case 'task':
      return t('components.native-chat.agentMessage.kind.task', 'Task')
    case 'worker':
    case 'coordinator':
    case 'generic':
      return null
  }
}

type AgentMessageCardProps = {
  message: NativeChatMessage
  from: AgentMessageSource
  runtimeContext?: RuntimeFileOperationArgs | null
  textAttachmentContent?: string
  onRefolded: () => void
}

/** A message between agents (a start, a task, a worker's update) as one line: the sender's agent mark
 *  with its worker's state, its name and the message's first line, with the whole message opening below. */
export function NativeChatAgentMessageCard(props: AgentMessageCardProps): React.JSX.Element {
  const { message, from, runtimeContext, onRefolded } = props
  const owner = useNativeChatVisualOwner()
  const worktreeId = owner?.worktreeId ?? runtimeContext?.worktreeId ?? null
  const target = owner?.target ?? runtimeContext?.target
  const folded = useMemo(
    () => foldedMailCard(message.blocks, from, message.shortened),
    [message.blocks, from, message.shortened]
  )
  if (folded) {
    return (
      <NativeChatFoldedMailCard
        message={message}
        from={from}
        folded={folded}
        worktreeId={worktreeId}
        target={target}
        runtimeContext={runtimeContext}
        onRefolded={onRefolded}
      />
    )
  }
  return <SingleAgentMessageCard {...props} worktreeId={worktreeId} target={target} />
}

function SingleAgentMessageCard({
  message,
  from,
  runtimeContext,
  textAttachmentContent,
  onRefolded,
  worktreeId,
  target
}: AgentMessageCardProps & {
  worktreeId: string | null
  target?: RuntimeClientTarget
}): React.JSX.Element {
  const t = useTranslate()
  // A sender's status change redraws the row; the body's text and first line are read once per body.
  const text = useMemo(
    () => agentMessageTranscriptText(message.blocks, from, message.shortened),
    [message.blocks, from, message.shortened]
  )
  const worker = agentMessageSessionWorker(message, useNativeChatWorkers())
  const sender = agentMessagePrimarySender(from)
  const dispatchId = message.agentStartDispatchId ?? worker?.dispatchId
  const { shown, more } = agentMessageSendersShown(from)
  // Mail from several senders resolves each by its own address, as the sender names do.
  const senderDispatchId = shown.length > 1 ? undefined : dispatchId
  const canCopy = agentMessageCanCopy(text)
  const merged = message.mergedEvents ?? []
  const hasImages = message.blocks.some((block) => block.type === 'image-ref')
  const expandable = canCopy || merged.length > 0 || hasImages
  const heading = agentMessageHeading(from, message)
  const words = agentMessageRowLead(heading, t)
  const preview = useMemo(() => agentMessagePreviewLine(text), [text])
  const senderName = useAgentMessageSenderName(sender, worktreeId, target, senderDispatchId)
  const label = foldedMailSenderLabel(sender, senderName, agentMessageRowFallback(heading, t))
  const title = agentMessageHeadingNamesRecipient(heading)
    ? agentMessageRowRecipientName(label, t)
    : label
  const view = useAgentMessageSenderView(sender, worktreeId, target, dispatchId)
  // Not taken by the agent yet: dimmed, with no time, until its delivered row replaces it in place.
  const waiting = message.queued === true
  const waitingId = agentMessageWaitingQueuedId(message)
  const badge = worker
    ? worker.state === 'failed'
      ? 'failed'
      : sessionWorkerActivityBadge(worker)
    : sender?.party.address.startsWith('dispatch:')
      ? senderActivityBadge(view.dot)
      : sender?.relation !== 'worker' && view.dot === 'working'
        ? 'running'
        : null
  return (
    <NativeChatAgentMessageRow
      className={waiting ? 'w-full opacity-70' : 'w-full'}
      icon={<AgentMessageAvatar sender={sender} agentType={worker?.agent ?? view.agentType} />}
      badge={waiting && badge !== 'failed' ? null : badge}
      kind={kindWord(heading, t)}
      lead={words}
      spokenNames={`${label}${shown.length + more > 1 ? ` +${shown.length + more - 1}` : ''}`}
      names={(spoken) => (
        <NativeChatAgentMessageSenderNames
          from={from}
          shown={shown}
          more={more}
          chatWorktreeId={worktreeId}
          target={target}
          dispatchId={dispatchId}
          spoken={spoken}
          name={senderName}
          label={label}
          title={title}
        />
      )}
      preview={preview.line}
      more={
        preview.more ||
        merged.length > 0 ||
        hasImages ||
        textAttachmentContent !== undefined ||
        message.shortened === true
      }
      timestamp={waiting ? null : message.timestamp}
      spokenState={
        waiting
          ? t('components.native-chat.agentMessage.row.notSentYet', 'not sent yet')
          : undefined
      }
      action={
        waitingId ? <NativeChatWaitingAgentMailActions queuedMessageId={waitingId} /> : undefined
      }
      disclosureKey={`agent-message:${message.queuedMessageId ?? message.id}`}
      onOpenChange={(open) => {
        if (!open) {
          requestAnimationFrame(onRefolded)
        }
      }}
      details={
        expandable ? (
          <>
            <NativeChatImageAttachments
              blocks={message.blocks}
              runtimeContext={runtimeContext}
              enablePreview={runtimeContext !== undefined}
            />
            <NativeChatTextAttachments
              content={textAttachmentContent ?? text}
              structured={textAttachmentContent !== undefined}
              runtimeContext={runtimeContext}
              renderText={() => (
                <NativeChatMarkdown
                  rowKey={message.id}
                  data-native-chat-find-entry={message.id}
                  content={text}
                  variant="document"
                  className="text-sm"
                  renderCodeBlock={NativeChatCodeBlock}
                />
              )}
            />
            {merged.map((earlier) => (
              <MergedAgentMessage key={earlier.id} message={earlier} newerLead={words} />
            ))}
          </>
        ) : null
      }
    />
  )
}

/** An earlier message about the same Dispatch, under the newer row it merged into: its time (and
 *  its lead when it differs, as "Started", with the items its start was for), then its words. */
function MergedAgentMessage({
  message,
  newerLead
}: {
  message: NativeChatMessage
  newerLead: string
}): React.JSX.Element {
  const t = useTranslate()
  const from = message.from
  const heading = from && agentMessageHeading(from, message)
  const text = agentMessageTranscriptText(message.blocks, from, message.shortened)
  return (
    <>
      <p className="flex min-w-0 items-center gap-1 text-xs text-chat-foreground-faint">
        {heading && agentMessageRowLead(heading, t) !== newerLead ? (
          <span>{agentMessageRowLead(heading, t, true)}</span>
        ) : null}
        <NativeChatMessageTimestamp timestamp={message.timestamp} />
      </p>
      {text.trim() ? (
        <NativeChatMarkdown
          rowKey={message.id}
          data-native-chat-find-entry={message.id}
          content={text}
          variant="document"
          className="text-sm"
          renderCodeBlock={NativeChatCodeBlock}
        />
      ) : null}
    </>
  )
}

function AgentMessageAvatar({
  sender,
  agentType
}: {
  sender: AgentMessageSource['senders'][number] | undefined
  agentType: ReturnType<typeof useAgentMessageSenderView>['agentType']
}): React.JSX.Element {
  return !agentType && agentMessageSenderIsSelfNamed(sender) ? (
    <SquareTerminal className="size-3.5 text-muted-foreground" aria-hidden />
  ) : (
    <AgentTypeIcon agentType={agentType} size={14} />
  )
}
