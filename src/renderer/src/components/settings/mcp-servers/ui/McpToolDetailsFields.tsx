import { useTranslate } from '@/i18n/use-translate'
import { AGENT_TOOL_NAME_PATTERN, AgentToolUrl } from '../../../../../../shared/agent-tools'
import { createNonSecureContextUuid as createBrowserUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { McpToolSecretRows } from './McpToolSecretRows'
import type { AgentToolDraft } from '../../../../../../shared/agent-tools/agent-tool-draft'

export function McpToolDetailsFields({
  draft,
  onChange,
  focusName = false,
  forBot = true
}: {
  draft: AgentToolDraft
  onChange: (draft: AgentToolDraft) => void
  focusName?: boolean
  /** The notes about an agent's computer and its CLI's sign-in; Settings › MCP servers has neither. */
  forBot?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const patch = (changes: Partial<AgentToolDraft>) => onChange({ ...draft, ...changes })
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="agent-tool-mode">
          {t('settings.agentTools.tools.details.serverType', 'Server type')}
        </Label>
        <Select
          value={draft.mode}
          onValueChange={(mode) => {
            if (mode === 'url' || mode === 'command') {
              patch({ mode })
            }
          }}
        >
          <SelectTrigger id="agent-tool-mode" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="url">
              {t('settings.agentTools.tools.details.urlMode', 'Connect to a URL')}
            </SelectItem>
            <SelectItem value="command">
              {t('settings.agentTools.tools.details.commandMode', 'Run a command')}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor="agent-tool-name">
          {t('settings.agentTools.tools.details.serverName', 'Server name')}
        </Label>
        <Input
          id="agent-tool-name"
          autoFocus={focusName}
          maxLength={64}
          aria-invalid={draft.name !== '' && !AGENT_TOOL_NAME_PATTERN.test(draft.name)}
          value={draft.name}
          onChange={(event) => patch({ name: event.target.value })}
          autoComplete="off"
        />
      </div>
      {draft.mode === 'url' ? (
        <>
          <div className="space-y-1">
            <Label htmlFor="agent-tool-url">
              {t('settings.agentTools.tools.details.url', 'Server URL')}
            </Label>
            <Input
              id="agent-tool-url"
              variant="code"
              value={draft.url}
              aria-invalid={draft.url !== '' && !AgentToolUrl.safeParse(draft.url).success}
              onChange={(event) => patch({ url: event.target.value })}
              placeholder={t(
                'settings.agentTools.tools.details.urlPlaceholder',
                'https://example.com/mcp'
              )}
            />
          </div>
          <p hidden={!forBot} className="text-xs text-muted-foreground">
            {t(
              'settings.agentTools.tools.details.transport',
              'Streamable HTTP · localhost means this agent’s computer.'
            )}
          </p>
          <div className="space-y-2">
            <Label>{t('settings.agentTools.tools.details.headers', 'Headers')}</Label>
            <McpToolSecretRows
              kind="header"
              rows={draft.headers}
              onChange={(headers) => patch({ headers })}
              locked={!forBot}
            />
          </div>
          <p hidden={!forBot} className="text-xs text-muted-foreground">
            {t(
              'settings.agentTools.tools.details.authHint',
              'If the server needs browser sign-in, Sign in appears after its native check.'
            )}
          </p>
        </>
      ) : (
        <>
          <div className="space-y-1">
            <Label htmlFor="agent-tool-command">
              {t('settings.agentTools.tools.details.executable', 'Executable')}
            </Label>
            <Input
              id="agent-tool-command"
              variant="code"
              value={draft.command}
              aria-invalid={
                draft.command !== draft.command.trim() || /[\r\n\0]/.test(draft.command)
              }
              onChange={(event) => patch({ command: event.target.value })}
              placeholder={t('settings.agentTools.tools.details.commandPlaceholder', 'npx')}
            />
          </div>
          <div className="space-y-2">
            <Label>{t('settings.agentTools.tools.details.args', 'Arguments')}</Label>
            {draft.args.map((arg, index) => (
              <div key={arg.id} className="flex gap-2">
                <Input
                  variant="code"
                  className="min-w-0 flex-1"
                  aria-label={t(
                    'settings.agentTools.tools.details.argumentLabel',
                    'Argument {{index}}',
                    {
                      index: index + 1
                    }
                  )}
                  value={arg.value}
                  onChange={(event) =>
                    patch({
                      args: draft.args.map((value, i) =>
                        i === index ? { ...value, value: event.target.value } : value
                      )
                    })
                  }
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t(
                    'settings.agentTools.tools.details.removeArgumentLabel',
                    'Remove argument {{index}}',
                    { index: index + 1 }
                  )}
                  onClick={() => patch({ args: draft.args.filter((_, i) => i !== index) })}
                >
                  {t('settings.agentTools.tools.details.remove', 'Remove')}
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="link"
              size="inlineText"
              onClick={() =>
                patch({ args: [...draft.args, { id: createBrowserUuid(), value: '' }] })
              }
            >
              {t('settings.agentTools.tools.details.addArg', '+ Add argument')}
            </Button>
            <p hidden={!forBot} className="text-xs text-muted-foreground">
              {t(
                'settings.agentTools.tools.details.argsHint',
                'One exact argument per row. Spaces and empty arguments are preserved.'
              )}
            </p>
          </div>
          <div className="space-y-2">
            <Label>{t('settings.agentTools.tools.details.env', 'Environment variables')}</Label>
            <McpToolSecretRows
              kind="variable"
              rows={draft.env}
              onChange={(env) => patch({ env })}
              locked={!forBot}
            />
          </div>
        </>
      )}
    </div>
  )
}
