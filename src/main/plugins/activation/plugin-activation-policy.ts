import {
  getPluginActivationState,
  type PluginActivationState,
  type PluginConsentLists
} from '../../../shared/plugins/approval/plugin-consent-state'
import type { ValidDiscoveredPlugin } from '../discovery/plugin-discovery'
import type { PluginServiceOptions } from '../plugin-service-options'

export function snapshotPluginConsentLists(
  source: Pick<PluginServiceOptions, 'getPluginConsents' | 'getDisabledPlugins'>
): PluginConsentLists {
  return {
    pluginConsents: source.getPluginConsents(),
    disabledPlugins: source.getDisabledPlugins()
  }
}

export function isPluginApproved(
  enabled: boolean,
  plugin: ValidDiscoveredPlugin,
  lists: PluginConsentLists
): boolean {
  return enabled && installedPluginActivationState(plugin, lists) === 'approved'
}

function installedPluginActivationState(
  plugin: ValidDiscoveredPlugin,
  lists: PluginConsentLists
): PluginActivationState {
  return getPluginActivationState(plugin.pluginKey, plugin.consentFingerprint, lists)
}

/** The settings every plugin policy decision reads. */
export type PluginPolicySource = Pick<
  PluginServiceOptions,
  'isPluginSystemEnabled' | 'getPluginConsents' | 'getDisabledPlugins'
>

/** Live consent state. The feature flag is an authority boundary, not only a discovery hint:
 *  callers fail closed immediately even before async reconciliation ends. */
export function livePluginActivationState(
  source: PluginPolicySource,
  plugin: ValidDiscoveredPlugin
): PluginActivationState {
  if (!source.isPluginSystemEnabled()) {
    return 'disabled'
  }
  return installedPluginActivationState(plugin, snapshotPluginConsentLists(source))
}
