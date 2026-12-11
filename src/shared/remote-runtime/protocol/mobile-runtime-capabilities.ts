import { NOTIFICATIONS_DESKTOP_PRESENCE_RUNTIME_CAPABILITY } from '../../app-lifecycle/presence/desktop-client-presence'
import { MOBILE_RELAY_RUNTIME_CAPABILITIES } from '../relay/mobile-desktop-relay-contract'

// Hosts without this capability refuse a phone's repo.add/clone/create and folderWorkspace.create.
export const MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY = 'mobile.project-admission.v1' as const

export const MOBILE_CLONE_CANCEL_RUNTIME_CAPABILITY = 'mobile.clone-cancel.v1' as const

export const MOBILE_RUNTIME_CAPABILITIES = [
  'mobile.tasks.v1',
  MOBILE_PROJECT_ADMISSION_RUNTIME_CAPABILITY,
  MOBILE_CLONE_CANCEL_RUNTIME_CAPABILITY,
  NOTIFICATIONS_DESKTOP_PRESENCE_RUNTIME_CAPABILITY,
  ...MOBILE_RELAY_RUNTIME_CAPABILITIES
] as const
