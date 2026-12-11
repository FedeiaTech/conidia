import type { Store } from '../../persistence/loading-store/store'
import type { ConidiaRuntimeService } from '../../runtime/conidia-runtime'
import { registerSshHandlers } from '../../ipc/ssh/ssh'
import { mainProcessState as state } from '../main-process-state'

/** Register SSH before any window so headless serve can list/connect targets; later window registration is idempotent. */
export async function registerHeadlessServeSshHandlers(
  store: Store,
  runtime: ConidiaRuntimeService
): Promise<void> {
  await registerSshHandlers(store, () => state.mainWindow ?? null, runtime)
}
