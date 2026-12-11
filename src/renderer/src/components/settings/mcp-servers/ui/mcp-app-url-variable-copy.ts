// A catalog app's URL-blank words in the user's language; the vendors' site codes stay as they are.
import type { useTranslate } from '@/i18n/use-translate'
import type {
  AgentMcpAppSite,
  AgentMcpAppUrlVariable
} from '../../../../../../shared/agent-tools/agent-mcp-apps'

type Translate = ReturnType<typeof useTranslate>

/** The field's label; an app this file doesn't know keeps the catalog's English. */
export function urlVariableLabel(
  t: Translate,
  appId: string,
  variable: AgentMcpAppUrlVariable
): string {
  switch (appId) {
    case 'datadog':
      return t('agentTools.apps.mcp.datadog.siteLabel', 'Datadog site')
    case 'intercom':
      return t('agentTools.apps.mcp.intercom.siteLabel', 'Intercom region')
    case 'gitlab':
      return t('agentTools.apps.mcp.gitlab.hostLabel', 'GitLab address (optional)')
    default:
      return variable.label
  }
}

export function urlVariableHint(t: Translate, appId: string, hint: string): string {
  return appId === 'gitlab'
    ? t(
        'agentTools.apps.mcp.gitlab.hostHint',
        'For self-managed or Dedicated. Leave empty for GitLab.com.'
      )
    : hint
}

export function sitePlace(t: Translate, site: AgentMcpAppSite): string {
  switch (site.place) {
    case 'United States':
      return t('agentTools.apps.mcp.place.unitedStates', 'United States')
    case 'US East':
      return t('agentTools.apps.mcp.place.usEast', 'US East')
    case 'US West':
      return t('agentTools.apps.mcp.place.usWest', 'US West')
    case 'US Central':
      return t('agentTools.apps.mcp.place.usCentral', 'US Central')
    case 'Europe':
      return t('agentTools.apps.mcp.place.europe', 'Europe')
    case 'Japan':
      return t('agentTools.apps.mcp.place.japan', 'Japan')
    case 'Australia':
      return t('agentTools.apps.mcp.place.australia', 'Australia')
    case 'United Kingdom':
      return t('agentTools.apps.mcp.place.unitedKingdom', 'United Kingdom')
    default:
      return site.place
  }
}
