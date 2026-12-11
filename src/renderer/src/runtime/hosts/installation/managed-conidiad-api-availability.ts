import type { ManagedConidiadPreloadApi } from '../../../../../preload/api/runtime/managed-conidiad-api'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

/** Web fallback stubs cannot manage SSH hosts. */
export function getManagedConidiadApi(): ManagedConidiadPreloadApi | undefined {
  return isWebClientLocation() ? undefined : window.api.runtimeEnvironments.managedConidiad
}
