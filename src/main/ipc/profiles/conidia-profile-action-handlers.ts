import { ipcMain, type WebContents } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import { relaunchApp, type AppRelaunchReason } from '../../startup/quit/app-relaunch'
import { quitProcess } from '../../startup/quit/process-quit-request'
import type {
  CreateLocalConidiaProfileArgs,
  CreateLocalConidiaProfileResult,
  FindConidiaProfileProjectsByPathArgs,
  FindConidiaProfileProjectsByPathResult,
  SwitchConidiaProfileArgs,
  SwitchConidiaProfileResult,
  TransferConidiaProfileProjectArgs,
  TransferConidiaProfileProjectResult
} from '../../../shared/conidia-profiles/conidia-profiles'
import {
  createLocalConidiaProfile,
  getConidiaProfileListState,
  setActiveConidiaProfile
} from '../../conidia-profiles/profile-index-store'
import { initializeNewConidiaProfileState } from '../../conidia-profiles/storage/new-profile-state'
import { getProfileUserDataPath } from '../../conidia-profiles/profile-storage-paths'
import { transferConidiaProfileProject } from '../../conidia-profiles/project-transfer/profile-project-transfer'
import { transferActiveProfileProject } from '../../conidia-profiles/project-transfer/profile-active-transfer'
import { findConidiaProfileProjectsByPath } from '../../conidia-profiles/catalog/profile-project-presence'
import {
  flushActiveProfileBeforeFileMutation,
  flushActiveProfileBeforeRelaunch
} from '../../conidia-profiles/storage/profile-persistence-deadline'
import { normalizeExecutionHostId } from '../../../shared/execution-host/execution-host'
import { profileIdFromArgs } from './conidia-profile-id-arg'
import { transferProjectArgsFromUnknown } from './conidia-profile-project-transfer-args'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export type RegisterConidiaProfileHandlersOptions = {
  onBeforeRelaunch?: () => void | Promise<void>
}

function findProjectsByPathArgsFromUnknown(args: unknown): FindConidiaProfileProjectsByPathArgs {
  if (!args || typeof args !== 'object') {
    throw new Error('invalid_conidia_profile_project_path')
  }
  const candidate = args as FindConidiaProfileProjectsByPathArgs
  const path = typeof candidate.path === 'string' ? candidate.path.trim() : ''
  if (!path) {
    throw new Error('invalid_conidia_profile_project_path')
  }
  let executionHostId: FindConidiaProfileProjectsByPathArgs['executionHostId'] = null
  if (candidate.executionHostId !== null && candidate.executionHostId !== undefined) {
    if (typeof candidate.executionHostId !== 'string') {
      throw new Error('invalid_conidia_profile_project_path')
    }
    executionHostId = normalizeExecutionHostId(candidate.executionHostId)
    if (!executionHostId) {
      throw new Error('invalid_conidia_profile_project_path')
    }
  }
  return {
    path,
    connectionId:
      typeof candidate.connectionId === 'string' ? candidate.connectionId.trim() || null : null,
    executionHostId,
    excludeProfileId:
      typeof candidate.excludeProfileId === 'string'
        ? candidate.excludeProfileId.trim() || null
        : null
  }
}

async function runBeforeProfileRelaunch(
  onBeforeRelaunch?: () => void | Promise<void>
): Promise<void> {
  try {
    await onBeforeRelaunch?.()
  } catch (error) {
    console.warn(
      '[conidia-profiles] Pre-relaunch cleanup failed; continuing profile switch:',
      error instanceof Error ? error.name : typeof error
    )
  }
}

type ProfileRelaunchReason = Extract<AppRelaunchReason, `profile-${string}`>

function scheduleProfileRelaunch(reason: ProfileRelaunchReason, sender: WebContents): void {
  if (!sender.isDestroyed()) {
    sender.send('app:restart-committed')
  }
  setTimeout(() => {
    relaunchApp(reason)
    // Normal quit preserves renderer scrollback, PTY teardown, stats flush and final daemon checkpoints.
    quitProcess()
  }, 150)
}

export function registerConidiaProfileActionHandlers(
  store: Store,
  options: RegisterConidiaProfileHandlersOptions = {},
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'conidiaProfiles:createLocal',
    (_event, args?: CreateLocalConidiaProfileArgs): CreateLocalConidiaProfileResult => {
      const result = createLocalConidiaProfile(args)
      initializeNewConidiaProfileState(result.profile.id, store.getSettings().telemetry)
      return result
    }
  )

  ipc.handle(
    'conidiaProfiles:switch',
    async (event, args: SwitchConidiaProfileArgs): Promise<SwitchConidiaProfileResult> => {
      const profileId = profileIdFromArgs(args)
      const current = getConidiaProfileListState()
      if (profileId === current.activeProfileId) {
        return { status: 'already-active' }
      }

      // Flush the source profile before switching the startup index; keep its writer alive through relaunch cleanup.
      await flushActiveProfileBeforeRelaunch(store)
      setActiveConidiaProfile(profileId)
      await runBeforeProfileRelaunch(options.onBeforeRelaunch)

      scheduleProfileRelaunch('profile-switch', event.sender)

      return { status: 'relaunching' }
    }
  )

  ipc.handle(
    'conidiaProfiles:transferProject',
    async (
      event,
      rawArgs: TransferConidiaProfileProjectArgs
    ): Promise<TransferConidiaProfileProjectResult> => {
      const args = transferProjectArgsFromUnknown(rawArgs)
      const current = getConidiaProfileListState()
      if (args.targetProfileId === current.activeProfileId) {
        throw new Error('active_target_conidia_profile_transfer_requires_relaunch')
      }
      if (args.mode === 'move' && args.sourceProfileId === current.activeProfileId) {
        // Finish transfer before relaunch side effects so validation failure cannot strand the app quitting.
        const result = await transferActiveProfileProject(
          args,
          getProfileUserDataPath(),
          store,
          async () => {
            await runBeforeProfileRelaunch(options.onBeforeRelaunch)
            scheduleProfileRelaunch('profile-transfer', event.sender)
          }
        )
        if (result.status === 'transferred') {
          await runBeforeProfileRelaunch(options.onBeforeRelaunch)
          try {
            setActiveConidiaProfile(args.targetProfileId)
          } finally {
            // The source has already changed and its writer cannot resume.
            scheduleProfileRelaunch('profile-transfer', event.sender)
          }
          return { ...result, willRelaunch: true }
        }
        return result
      }
      if (args.sourceProfileId !== current.activeProfileId) {
        await store.flushPendingOrThrowAsync({ drainToStableGeneration: false })
        return transferConidiaProfileProject(args, getProfileUserDataPath())
      }
      const maintenance = await flushActiveProfileBeforeFileMutation(store)
      try {
        return transferConidiaProfileProject(args, getProfileUserDataPath())
      } finally {
        await maintenance.resume()
      }
    }
  )

  ipc.handle(
    'conidiaProfiles:findProjectProfiles',
    (
      _event,
      rawArgs: FindConidiaProfileProjectsByPathArgs
    ): FindConidiaProfileProjectsByPathResult =>
      findConidiaProfileProjectsByPath(
        findProjectsByPathArgsFromUnknown(rawArgs),
        getProfileUserDataPath()
      )
  )
}
