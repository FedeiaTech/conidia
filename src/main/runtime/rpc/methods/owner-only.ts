import { InvalidArgumentError, type RpcContext } from '../core'
import { isAgentRpcCaller } from '../callers/rpc-caller-identity'

/** Buttons in the owner's Conidia; an agent's CLI never presses them. */
export function ownerOnly(context: RpcContext, refusal: string): void {
  if (isAgentRpcCaller(context.caller)) {
    throw new InvalidArgumentError(refusal)
  }
}
