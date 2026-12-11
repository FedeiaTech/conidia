// Exit 0 means JSON was printed; read its outcome. Exit 64 is invalid input, 1 is failure without exit proof.
import {
  CONIDIAD_CANCEL_MANAGED_STOP_FLAG,
  CONIDIAD_COMPLETE_MANAGED_STOP_FLAG,
  CONIDIAD_MANAGED_STOP_REQUEST_FILE_FLAG,
  ConidiadManagedStopRequestSchema,
  type ConidiadManagedStopCancellation,
  type ConidiadManagedStopCompletion,
  type ConidiadManagedStopRequest
} from '../../../../shared/remote-runtime/conidiad-lifecycle/conidiad-stop-request'
import { cancelConidiadManagedStop } from './conidiad-managed-stop-cancellation'
import { readConidiadCompletedStopReceipt } from './conidiad-completed-stop-receipt'
import { readConidiadManagedStopRequest } from './conidiad-managed-stop-request'
import { ZodError } from 'zod'
import {
  completeConidiadManagedStop,
  type ConidiadManagedStopCompletionOptions
} from './conidiad-managed-stop-completion'

export async function runConidiadManagedStopCommand(
  argv: readonly string[],
  options: ConidiadManagedStopCompletionOptions = {}
): Promise<ConidiadManagedStopCompletion> {
  const request = parseRequestArgument(argv, CONIDIAD_COMPLETE_MANAGED_STOP_FLAG)
  const verdict = await completeConidiadManagedStop(request, options)
  const retirement =
    verdict === 'exited' && request.retireIdleDaemon
      ? readConidiadCompletedStopReceipt(request)?.retirement
      : undefined
  const completion: ConidiadManagedStopCompletion = {
    ...request,
    kind: 'conidiad_managed_stop_completion',
    verdict,
    receiptPersisted: verdict === 'exited',
    ...(retirement ? { retirement } : {})
  }
  process.stdout.write(`${JSON.stringify(completion)}\n`)
  return completion
}

export function runConidiadManagedStopCancelCommand(
  argv: readonly string[]
): ConidiadManagedStopCancellation {
  const request = parseRequestArgument(argv, CONIDIAD_CANCEL_MANAGED_STOP_FLAG)
  const cancellation: ConidiadManagedStopCancellation = {
    ...request,
    kind: 'conidiad_managed_stop_cancellation',
    outcome: cancelConidiadManagedStop(request)
  }
  process.stdout.write(`${JSON.stringify(cancellation)}\n`)
  return cancellation
}

function parseRequestArgument(argv: readonly string[], flag: string): ConidiadManagedStopRequest {
  if (argv[0] !== flag) {
    throw new Error('conidiad_managed_stop_invalid_arguments')
  }
  if (argv[1] === CONIDIAD_MANAGED_STOP_REQUEST_FILE_FLAG) {
    if (argv.length !== 3 || !argv[2]) {
      throw new Error('conidiad_managed_stop_invalid_arguments')
    }
    return readConidiadManagedStopRequest(argv[2])
  }
  if (argv.length !== 2 || !argv[1]) {
    throw new Error('conidiad_managed_stop_invalid_arguments')
  }
  return ConidiadManagedStopRequestSchema.parse(JSON.parse(argv[1]))
}

export const CONIDIAD_MANAGED_STOP_EXIT_VERDICT = 0
export const CONIDIAD_MANAGED_STOP_EXIT_FAILED = 1
export const CONIDIAD_MANAGED_STOP_EXIT_USAGE = 64

export async function runConidiadManagedStopCommandAndExit(argv: readonly string[]): Promise<void> {
  let code = CONIDIAD_MANAGED_STOP_EXIT_VERDICT
  try {
    if (argv[0] === CONIDIAD_CANCEL_MANAGED_STOP_FLAG) {
      runConidiadManagedStopCancelCommand(argv)
    } else {
      await runConidiadManagedStopCommand(argv)
    }
  } catch (error) {
    console.error('conidiad: managed stop failed:', error)
    code =
      error instanceof ZodError ||
      error instanceof SyntaxError ||
      (error instanceof Error && error.message === 'conidiad_managed_stop_invalid_arguments')
        ? CONIDIAD_MANAGED_STOP_EXIT_USAGE
        : CONIDIAD_MANAGED_STOP_EXIT_FAILED
  }
  // Drain stdout before exit: callers read the result to EOF.
  process.stdout.write('', () => process.exit(code))
}
