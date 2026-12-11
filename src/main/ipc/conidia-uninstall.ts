import { once } from 'node:events'
import { homedir } from 'node:os'
import { app, ipcMain, shell } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { spawnDetachedWithoutInheritance } from '@conidia/process-host/isolated-detached-spawn'
import {
  CONIDIA_UNINSTALL_STEPS,
  type ConidiaUninstallFinishAction,
  type ConidiaUninstallPlan,
  type ConidiaUninstallRunStepArgs
} from '../../shared/uninstall/conidia-uninstall-types'
import { getClaudeAgentViewService } from '../claude/agent-view/agent-view-service'
import type { Store } from '../persistence/loading-store/store'
import { getLinuxRootPackageType } from '../updater/linux-package/linux-update-package-type'
import {
  findWindowsUninstaller,
  resolveConidiaInstallIdentity
} from '../uninstall/conidia-install-identity'
import {
  buildConidiaUninstallPlan,
  runConidiaUninstallStep,
  type ConidiaUninstallHost
} from '../uninstall/conidia-uninstall-cleanup'
import {
  listConidiaUninstallSshHosts,
  removeConidiaUninstallSshHostHooks
} from '../uninstall/conidia-uninstall-ssh-hosts'
import { stopTerminalDaemonsForUninstall } from '../daemon/providers/lifecycle/daemon-uninstall-shutdown'
import { isLocalTerminalDaemonLive } from '../daemon/launch/local-terminal-daemon-stop'
import { readLocalCliInstallStatus, removeLocalCliRegistration } from './cli'

async function createHost(store: Store): Promise<ConidiaUninstallHost> {
  const userDataPath = app.getPath('userData')
  return {
    platform: process.platform,
    homeDir: homedir(),
    userDataPath,
    uid: process.getuid?.() ?? 0,
    identity: await resolveConidiaInstallIdentity({
      platform: process.platform,
      isPackaged: app.isPackaged,
      exePath: app.getPath('exe'),
      homeDir: homedir(),
      env: process.env,
      linuxPackageType: process.platform === 'linux' ? getLinuxRootPackageType() : null
    }),
    disableAgentStatusHooks: async () => {
      await store.updateSettingsAndFlush(
        { agentStatusHooksEnabled: false },
        { notifyListeners: true }
      )
      // Settle the agent-view disable so it can't rewrite the marker after cleanup deletes it.
      await getClaudeAgentViewService().reconcile(store.getSettings())
    },
    getCliStatus: readLocalCliInstallStatus,
    removeCli: removeLocalCliRegistration,
    listHosts: () => listConidiaUninstallSshHosts(userDataPath),
    removeHostHooks: (hostId) => removeConidiaUninstallSshHostHooks(userDataPath, hostId),
    isTerminalDaemonLive: () => isLocalTerminalDaemonLive(userDataPath),
    stopTerminalDaemon: () => stopTerminalDaemonsForUninstall(userDataPath)
  }
}

async function openWindowsUninstaller(appPath: string | null): Promise<void> {
  const uninstaller =
    process.platform === 'win32' && appPath ? await findWindowsUninstaller(appPath) : null
  if (!appPath || !uninstaller) {
    throw new Error('The Conidia uninstaller was not found.')
  }
  const child = spawnDetachedWithoutInheritance({ program: uninstaller, args: [], cwd: appPath })
  child.unref()
  // Quit only once it starts; a refused launch rejects to Settings' error toast.
  await once(child, 'spawn')
}

export function registerConidiaUninstallHandlers(
  store: Store,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  // Steps update the plan the renderer last read, so retries keep earlier results.
  let current: ConidiaUninstallPlan | null = null

  ipc.handle('conidiaUninstall:getPlan', async (): Promise<ConidiaUninstallPlan> => {
    current = await buildConidiaUninstallPlan(await createHost(store))
    return current
  })

  ipc.handle(
    'conidiaUninstall:runStep',
    async (_event, args: ConidiaUninstallRunStepArgs): Promise<ConidiaUninstallPlan> => {
      if (!CONIDIA_UNINSTALL_STEPS.includes(args?.step)) {
        throw new Error(`Unknown uninstall step: ${String(args?.step)}`)
      }
      const only = Array.isArray(args.only)
        ? args.only.filter((id): id is string => typeof id === 'string')
        : undefined
      const host = await createHost(store)
      current = await runConidiaUninstallStep(
        current ?? (await buildConidiaUninstallPlan(host)),
        args.step,
        host,
        only
      )
      return current
    }
  )

  ipc.handle(
    'conidiaUninstall:finish',
    async (_event, action: ConidiaUninstallFinishAction): Promise<void> => {
      const appPath = current?.appPath ?? (await createHost(store)).identity.appPath
      if (action === 'reveal-app') {
        if (appPath) {
          shell.showItemInFolder(appPath)
        }
        return
      }
      if (action === 'open-windows-uninstaller') {
        await openWindowsUninstaller(appPath)
        app.quit()
        return
      }
      if (action === 'quit') {
        app.quit()
      }
    }
  )
}
