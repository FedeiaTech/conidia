import type { RuntimeNotifier } from './runtime-notifier-contract'
import { ConidiaRuntimeWithPtyController } from '../../terminal/lifecycle/conidia-runtime-pty-controller'

export abstract class RuntimeNotifierBinding extends ConidiaRuntimeWithPtyController {
  setNotifier(notifier: RuntimeNotifier | null): void {
    this.notifier = notifier
    if (notifier) {
      this.repositoryForkBackfill.start()
      queueMicrotask(() => this.retrySleptMailboxWakes())
    }
  }

  protected countTerminalSideEffectConsumingClientEventListeners(): number {
    return this.clientEvents.countTerminalSideEffectConsumers()
  }
}
