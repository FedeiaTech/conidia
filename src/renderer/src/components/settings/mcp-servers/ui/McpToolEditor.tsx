import { useTranslate } from '@/i18n/use-translate'
import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/class-names'
import {
  freeAgentToolName,
  type AgentToolContext,
  type AgentToolDetails,
  type AgentToolInput,
  type AgentToolServer
} from '../../../../../../shared/agent-tools'
import { ImeTextarea } from '@/lib/text-input/ime/ime-text-field'
import { parseAgentToolPaste } from '../../../../../../shared/agent-tool-paste'
import { mcpToolErrorMessage } from './mcp-tool-errors'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import {
  agentToolDraftError,
  agentToolDraftInput,
  draftFromServer,
  emptyAgentToolDraft
} from '../../../../../../shared/agent-tools/agent-tool-draft'
import { McpToolDetailsFields } from './McpToolDetailsFields'
import { McpToolPastedServers } from './McpToolPastedServers'

/** The editor outside an agent (Settings › MCP servers): its own words, and no agent facts. */
export type AgentToolEditorWords = {
  sourceLabel: string
  sourceHint: string
  nameTaken: (name: string) => string
}

// The source field as a growing box, for a pasted config: the input's look, many lines.
const SOURCE_BOX =
  'block max-h-60 min-h-9 w-full resize-none rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none [field-sizing:content] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30 data-[code=true]:font-mono data-[code=true]:text-xs'

export function McpToolEditor({
  context,
  host,
  saved,
  taken,
  onSave,
  onCancel,
  onSavingChange,
  words,
  parsePaste,
  onSaveMany,
  initial
}: {
  context: AgentToolContext | Pick<AgentToolContext, 'platform'>
  /** The agent's computer when it is a paired server; null for this one. */
  host: string | null
  saved?: AgentToolDetails
  taken: ReadonlySet<string>
  onSave: (input: AgentToolInput) => Promise<void>
  onCancel: () => void
  onSavingChange?: (saving: boolean) => void
  words?: AgentToolEditorWords
  /** The servers a paste names; one by default. */
  parsePaste?: (text: string) => AgentToolServer[]
  /** Adds the servers left checked from a paste that named several. */
  onSaveMany?: (inputs: AgentToolInput[]) => Promise<void>
  /** A new server's details to start from, e.g. a catalog app that needs a token header. */
  initial?: AgentToolServer
}): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState(() =>
    saved
      ? draftFromServer(saved.server)
      : initial
        ? draftFromServer(initial)
        : emptyAgentToolDraft()
  )
  const [source, setSource] = useState('')
  const [manual, setManual] = useState(Boolean(saved ?? initial))
  const [touched, setTouched] = useState(false)
  const [pending, setPending] = useState(false)
  const [expanded, setExpanded] = useState(Boolean(saved ?? initial))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pasteError, setPasteError] = useState<string | null>(null)
  // A paste naming several servers, and the names left checked.
  const [found, setFound] = useState<AgentToolServer[] | null>(null)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const detailsRef = useRef<HTMLDivElement>(null)

  // Prefilled catalog entries (e.g. GitHub token header) focus the empty secret input instead of the paste box.
  useEffect(() => {
    if (!initial || saved) {
      return
    }
    const emptySecret = detailsRef.current?.querySelector<HTMLInputElement>(
      'input[data-secret-value][value=""]'
    )
    emptySecret?.focus()
  }, [initial, saved])

  // A name already taken (before, or by an earlier try of this paste) is never added again.
  const picked =
    found?.filter((server) => checked.has(server.name) && !taken.has(server.name)) ?? []
  const many = found !== null && onSaveMany !== undefined
  const collision = !many && taken.has(draft.name)
  const invalid = many
    ? picked.length === 0
      ? t('settings.mcpServers.custom.noneChecked', 'Check a server to add.')
      : null
    : agentToolDraftError(draft, context.platform, t, saved)
  const hasDraftContent = Boolean(
    draft.name || draft.url || draft.command || draft.headers.length > 0 || draft.env.length > 0
  )
  // Don't show a red alert on a fresh prefilled catalog form before the user types or clicks Add,
  // but do show validation errors right away after a paste or manual edit.
  const showInvalid = Boolean(invalid) && (touched || (!initial && hasDraftContent))

  const apply = (text: string) => {
    setPending(false)
    setManual(false)
    setError(null)
    setFound(null)
    try {
      const servers = parsePaste
        ? parsePaste(text)
        : [parseAgentToolPaste(text, context.platform, t)]
      if (servers.length > 1) {
        setFound(servers)
        setChecked(new Set(servers.map((server) => server.name)))
        setDraft(emptyAgentToolDraft())
      } else {
        const nextDraft = servers[0] ? draftFromServer(servers[0]) : emptyAgentToolDraft()
        setDraft(nextDraft)
        if (servers[0] && agentToolDraftError(nextDraft, context.platform, t, saved)) {
          setExpanded(true)
          setTouched(true)
        }
      }
      setPasteError(null)
    } catch (caught) {
      setDraft(emptyAgentToolDraft())
      setPasteError(
        caught instanceof Error
          ? caught.message
          : t('agentTools.tools.pasteInvalid', 'The paste is invalid.')
      )
    }
  }
  const changeSource = (text: string): void => {
    setSource(text)
    if (manual) {
      setPending(true)
      setPasteError(null)
    } else {
      apply(text)
    }
  }
  const canSubmitUntouchedInitial = Boolean(initial) && !touched && !many
  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (busy || pending || pasteError || collision) {
          return
        }
        if (invalid) {
          setTouched(true)
          return
        }
        setBusy(true)
        onSavingChange?.(true)
        setError(null)
        const saving =
          many && found
            ? onSaveMany(picked.map((server) => agentToolDraftInput(draftFromServer(server))))
            : onSave(agentToolDraftInput(draft))
        void saving
          .catch((caught: unknown) => setError(mcpToolErrorMessage(caught)))
          .finally(() => {
            setBusy(false)
            onSavingChange?.(false)
          })
      }}
    >
      <fieldset disabled={busy} className="space-y-4">
        {'folder' in context && !words ? (
          <p className="text-xs text-muted-foreground">
            {host
              ? t(
                  'settings.agentTools.tools.details.executionContextOnHost',
                  '{{agent}} · {{host}}',
                  {
                    agent: getAgentLabel(context.agent),
                    host
                  }
                )
              : t(
                  'settings.agentTools.tools.details.executionContext',
                  '{{agent}} · This computer',
                  {
                    agent: getAgentLabel(context.agent)
                  }
                )}
            <br />
            {t('settings.agentTools.tools.details.workingFolder', 'Working folder:')}{' '}
            <span className="break-all font-mono">{context.folder}</span>
          </p>
        ) : null}
        {!saved ? (
          <div className="space-y-2">
            <Label htmlFor="agent-tool-source">
              {words?.sourceLabel ??
                t('settings.agentTools.tools.details.sourceLabel', 'Server URL or start command')}
            </Label>
            {words ? (
              <ImeTextarea
                id="agent-tool-source"
                autoFocus={!initial}
                rows={1}
                spellCheck={false}
                value={source}
                data-code={/\n/.test(source)}
                aria-invalid={Boolean(pasteError)}
                placeholder={t('settings.agentTools.tools.sourcePlaceholder', 'https://… or npx …')}
                className={SOURCE_BOX}
                onChange={(event) => changeSource(event.target.value)}
              />
            ) : (
              <Input
                id="agent-tool-source"
                autoFocus={!initial}
                value={source}
                aria-invalid={Boolean(pasteError)}
                placeholder={t('settings.agentTools.tools.sourcePlaceholder', 'https://… or npx …')}
                onChange={(event) => changeSource(event.target.value)}
              />
            )}
            <p hidden={many} className="text-xs text-muted-foreground">
              {words?.sourceHint ??
                t(
                  'settings.agentTools.tools.details.sourceHint',
                  'Paste a server URL or start command, or enter the details yourself.'
                )}
            </p>
          </div>
        ) : null}
        {many && found ? (
          <McpToolPastedServers
            servers={found}
            checked={checked}
            taken={taken}
            onCheckedChange={(name, on) =>
              setChecked((current) => {
                const next = new Set(current)
                if (on) {
                  next.add(name)
                } else {
                  next.delete(name)
                }
                return next
              })
            }
          />
        ) : null}
        {pending ? (
          <div className="space-y-2 rounded-md border border-border p-3" role="status">
            <p className="text-sm">
              {t(
                'settings.agentTools.tools.details.pasteDecision',
                'You’ve edited the details. Applying this paste will replace those edits.'
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => apply(source)}>
                {t('settings.agentTools.tools.details.usePaste', 'Use this paste')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPending(false)
                  setSource('')
                  setPasteError(null)
                  setExpanded(true)
                }}
              >
                {t('settings.agentTools.tools.details.keepDetails', 'Keep my details')}
              </Button>
            </div>
          </div>
        ) : null}
        <div className="!mb-2" hidden={many}>
          <Button
            type="button"
            variant="disclosure"
            size="sm"
            aria-expanded={expanded}
            aria-controls="agent-tool-details"
            onClick={() => setExpanded(!expanded)}
            className="-ml-2"
          >
            {t('settings.agentTools.tools.details.disclosure', 'Edit details')}
            <ChevronDown className={cn('size-4 transition-transform', expanded && 'rotate-180')} />
          </Button>
        </div>
        {expanded && !many ? (
          <div id="agent-tool-details" ref={detailsRef}>
            <McpToolDetailsFields
              forBot={!words}
              draft={draft}
              focusName={Boolean(saved)}
              onChange={(next) => {
                setDraft(next)
                setManual(true)
                setTouched(true)
                if (!pending) {
                  setSource('')
                }
                setPasteError(null)
                setError(null)
              }}
            />
          </div>
        ) : null}
        {collision ? (
          <div className="space-y-2" role="alert">
            <p className="text-xs text-destructive">
              {words
                ? words.nameTaken(draft.name)
                : t(
                    'settings.agentTools.tools.details.nameTaken',
                    'A tool named {{name}} already exists. Choose another name.',
                    { name: draft.name }
                  )}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setDraft({ ...draft, name: freeAgentToolName(draft.name, taken) })
                setManual(true)
                setTouched(true)
                setExpanded(true)
              }}
            >
              {t('settings.agentTools.tools.details.useName', 'Use {{name}}', {
                name: freeAgentToolName(draft.name, taken)
              })}
            </Button>
          </div>
        ) : null}
        {pasteError || error || showInvalid ? (
          <p className="text-xs text-destructive" role="alert">
            {pasteError ?? error ?? invalid}
          </p>
        ) : null}
        {draft.mode === 'command' && !words ? (
          <p className="text-xs text-muted-foreground">
            {host
              ? t(
                  'settings.agentTools.tools.details.commandWarningOnHost',
                  'The command runs in this agent’s home folder on {{host}}. Adding or saving can start it during the native check. Only add software you trust.',
                  { host }
                )
              : t(
                  'settings.agentTools.tools.details.commandWarning',
                  'The command runs in this agent’s home folder on this computer. Adding or saving can start it during the native check. Only add software you trust.'
                )}
          </p>
        ) : null}
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-border pt-3">
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
          {t('settings.agentTools.tools.details.cancel', 'Cancel')}
        </Button>
        <Button
          type="submit"
          size="sm"
          disabled={
            busy ||
            pending ||
            Boolean(pasteError) ||
            collision ||
            (Boolean(invalid) && !canSubmitUntouchedInitial)
          }
        >
          {busy
            ? t('settings.agentTools.tools.details.saving', 'Saving…')
            : saved
              ? t('settings.agentTools.tools.details.save', 'Save changes')
              : many
                ? t('settings.mcpServers.custom.addMany', 'Add {{count}} servers', {
                    count: picked.length,
                    defaultValue_one: 'Add {{count}} server'
                  })
                : t('settings.agentTools.tools.addButton', 'Add')}
        </Button>
      </div>
    </form>
  )
}
