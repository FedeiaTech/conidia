import './constants'
import { CONIDIA_BROWSER_PARTITION } from '../browser/browser-session-partition'
import type { ExecutionHostId } from '../execution-host/execution-host'

export const CONIDIA_PROFILE_INDEX_SCHEMA_VERSION = 1
export const DEFAULT_LOCAL_CONIDIA_PROFILE_ID = 'local-default'
export const DEFAULT_LOCAL_CONIDIA_PROFILE_NAME = 'Personal'
const LEGACY_CONIDIA_BROWSER_SESSION_PARTITION_PREFIX = 'persist:conidia-browser-session-'

export type ConidiaProfileAvatar = {
  kind: 'initials'
  initials: string
  color: 'neutral'
}

export type ConidiaProfileKind = 'local'

export type ConidiaProfileSummary = {
  id: string
  name: string
  avatar: ConidiaProfileAvatar
  kind: ConidiaProfileKind
  createdAt: number
  updatedAt: number
  lastOpenedAt: number
}

export type ConidiaProfileIndex = {
  schemaVersion: number
  activeProfileId: string
  profiles: ConidiaProfileSummary[]
}

export type ConidiaProfileListState = {
  activeProfileId: string
  profiles: ConidiaProfileSummary[]
}

export type ConidiaProfileListResult = ConidiaProfileListState & {
  // Gate the multi-profile switcher; default builds use one-profile account menus.
  multiProfileUi: boolean
}

export type CreateLocalConidiaProfileArgs = {
  name?: string
}

export type CreateLocalConidiaProfileResult = ConidiaProfileListState & {
  profile: ConidiaProfileSummary
}

export type SwitchConidiaProfileArgs = {
  profileId: string
}

export type SwitchConidiaProfileResult = {
  status: 'already-active' | 'relaunching'
}

export type TransferConidiaProfileProjectMode = 'move' | 'copy'

export type TransferConidiaProfileProjectArgs = {
  sourceProfileId: string
  targetProfileId: string
  repoId: string
  mode: TransferConidiaProfileProjectMode
}

export type FindConidiaProfileProjectsByPathArgs = {
  path: string
  connectionId?: string | null
  executionHostId?: ExecutionHostId | null
  excludeProfileId?: string | null
}

export type ConidiaProfileProjectPresence = {
  profileId: string
  profileName: string
  profileKind: ConidiaProfileKind
  repoId: string
  repoName: string
}

export type FindConidiaProfileProjectsByPathResult = {
  projects: ConidiaProfileProjectPresence[]
}

export type TransferConidiaProfileProjectResult =
  | {
      status: 'transferred'
      mode: TransferConidiaProfileProjectMode
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      targetRepoId: string
      targetProjectId: string | null
      willRelaunch?: boolean
    }
  | {
      status: 'duplicate-target'
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      duplicateRepoId: string
    }

export function createDefaultLocalConidiaProfile(now: number): ConidiaProfileSummary {
  return {
    id: DEFAULT_LOCAL_CONIDIA_PROFILE_ID,
    name: DEFAULT_LOCAL_CONIDIA_PROFILE_NAME,
    avatar: { kind: 'initials', initials: 'P', color: 'neutral' },
    kind: 'local',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  }
}

function profilePartitionHash(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function getConidiaProfileBrowserPartitionSegment(profileId: string): string {
  const safe = profileId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'profile'
  return `${safe}-${profilePartitionHash(profileId)}`
}

export function getConidiaProfileBrowserDefaultPartition(profileId: string): string {
  if (profileId === DEFAULT_LOCAL_CONIDIA_PROFILE_ID) {
    return CONIDIA_BROWSER_PARTITION
  }
  return `persist:conidia-profile-${getConidiaProfileBrowserPartitionSegment(profileId)}-browser-default`
}

export function getConidiaProfileBrowserSessionPartition(
  profileId: string,
  browserSessionProfileId: string
): string {
  if (profileId === DEFAULT_LOCAL_CONIDIA_PROFILE_ID) {
    return `${LEGACY_CONIDIA_BROWSER_SESSION_PARTITION_PREFIX}${browserSessionProfileId}`
  }
  return `persist:conidia-profile-${getConidiaProfileBrowserPartitionSegment(
    profileId
  )}-browser-session-${browserSessionProfileId}`
}
