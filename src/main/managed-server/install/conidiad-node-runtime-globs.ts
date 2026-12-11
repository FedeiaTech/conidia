import {
  CONIDIAD_NODE_RUNTIME_DIR_PREFIX,
  CONIDIAD_NODE_RUNTIME_POSIX_EXECUTABLE,
  CONIDIAD_RUNTIMES_DIRNAME
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { CONIDIAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { RELAY_REMOTE_DIR } from './remote-install-root'
import { CONIDIAD_MACHINE_HOMES_DIRNAME } from '../host-state/conidiad-machine-home'

/** POSIX shell glob words for conidiad's pinned Node runtimes; machine homes may hold other architectures, so callers must self-test each match. */
export function conidiadPosixNodeRuntimeGlobs(): [string, string] {
  const store = `${RELAY_REMOTE_DIR}/${CONIDIAD_RUNTIMES_DIRNAME}/${CONIDIAD_NODE_RUNTIME_DIR_PREFIX}`
  const executable = `/${CONIDIAD_NODE_RUNTIME_POSIX_EXECUTABLE}`
  const machineStores = `${RELAY_REMOTE_DIR}/${CONIDIAD_MACHINE_HOMES_DIRNAME}/`
  return [
    `"$HOME"/${quotePosixShell(store)}*${quotePosixShell(executable)}`,
    `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(store)}*${quotePosixShell(executable)}`
  ]
}

/** POSIX shell glob words for installed standalone Bun `conidiad` slots (used by stdio bridge when no Node store is present). */
export function conidiadPosixStandaloneBinaryGlobs(): [string, string] {
  const base = `${RELAY_REMOTE_DIR}/`
  const executable = `/${CONIDIAD_STANDALONE_POSIX_EXECUTABLE}`
  const machineStores = `${RELAY_REMOTE_DIR}/${CONIDIAD_MACHINE_HOMES_DIRNAME}/`
  return [
    `"$HOME"/${quotePosixShell(base)}*${quotePosixShell(executable)}`,
    `"$HOME"/${quotePosixShell(machineStores)}*/${quotePosixShell(base)}*${quotePosixShell(executable)}`
  ]
}
