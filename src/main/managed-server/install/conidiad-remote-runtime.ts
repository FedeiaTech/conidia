import {
  CONIDIAD_BUILD_TARGET_FILENAME,
  CONIDIAD_LAUNCHER_FILENAME,
  CONIDIAD_SERVER_ENTRY_FILENAME,
  CONIDIAD_NODE_RUNTIME_DIR_PREFIX,
  CONIDIAD_NODE_RUNTIME_MARKER_FILENAME,
  CONIDIAD_NODE_RUNTIME_POSIX_EXECUTABLE,
  CONIDIAD_RUNTIMES_DIRNAME,
  conidiadBunRuntimeFilename
} from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { CONIDIAD_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-standalone-executable'
import { assertPosixConidiadHost } from './conidiad-remote-host-support'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

// Assign the long slot path once to reduce command size on the wire.
function assignConidiadSlot(directory: string): string {
  return `conidiad_slot=${quotePosixShell(directory.replace(/\/+$/, ''))}; `
}

// Rollback must still accept legacy single-entry slots; standalone binaries need no script entry.
export function selectConidiadSlotEntryCommand(
  host: RemoteHostPlatform,
  directory: string
): string {
  assertPosixConidiadHost(host)
  const standalone = `"$conidiad_slot"/${quotePosixShell(CONIDIAD_STANDALONE_POSIX_EXECUTABLE)}`
  const server = `"$conidiad_slot"/${quotePosixShell(CONIDIAD_SERVER_ENTRY_FILENAME)}`
  const launcher = `"$conidiad_slot"/${quotePosixShell(CONIDIAD_LAUNCHER_FILENAME)}`
  return (
    `${assignConidiadSlot(directory)}` +
    `if [ -x ${standalone} ]; then conidiad_entry=; ` +
    `elif [ -f ${server} ]; then conidiad_entry=${server}; else conidiad_entry=${launcher}; fi`
  )
}

/** Set $conidiad_runtime or exit 78; callers decide what an absent marker means. */
export function conidiadNodeSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string
): string {
  assertPosixConidiadHost(host)
  const nodeMarker = `"$conidiad_slot"/${quotePosixShell(CONIDIAD_NODE_RUNTIME_MARKER_FILENAME)}`
  const nodeRuntimePrefix = `"\${conidiad_slot%/*}"/${quotePosixShell(
    `${CONIDIAD_RUNTIMES_DIRNAME}/${CONIDIAD_NODE_RUNTIME_DIR_PREFIX}`
  )}`
  const nodeExecutable = quotePosixShell(`/${CONIDIAD_NODE_RUNTIME_POSIX_EXECUTABLE}`)
  return (
    `${assignConidiadSlot(directory)}conidiad_node_sha=$(cat ${nodeMarker}) || exit 78; ` +
    // The digest becomes a path segment; reject non-SHA256 values.
    // Leading ( keeps the case pattern parseable inside command substitution.
    'case "$conidiad_node_sha" in ("" | *[!0-9a-f]*) exit 78;; esac; ' +
    '[ "${#conidiad_node_sha}" -eq 64 ] || exit 78; ' +
    `conidiad_runtime=${nodeRuntimePrefix}"$conidiad_node_sha"${nodeExecutable}; ` +
    '[ -x "$conidiad_runtime" ] || exit 78; '
  )
}

/** Keeps address space small under RLIMIT_AS: undici's WASM memory otherwise reserves 4-9 GiB.
 * Caps any WASM memory in conidiad at 64 MiB. Pinned Node only: older host Node rejects the flag. */
const CONIDIAD_PINNED_NODE_FLAGS = '--disable-wasm-trap-handler --wasm-max-mem-pages=1024'

/** Also sets $conidiad_runtime_flags. Legacy host Node fallback must never hide an incomplete Node or Bun slot. */
export function selectConidiadSlotRuntimeCommand(
  host: RemoteHostPlatform,
  directory: string,
  legacyNodePath: string
): string {
  assertPosixConidiadHost(host)
  const standalone = quotePosixShell(
    joinRemotePath(host, directory, CONIDIAD_STANDALONE_POSIX_EXECUTABLE)
  )
  const nodeMarker = quotePosixShell(
    joinRemotePath(host, directory, CONIDIAD_NODE_RUNTIME_MARKER_FILENAME)
  )
  const runtime = quotePosixShell(
    joinRemotePath(host, directory, conidiadBunRuntimeFilename(host.os))
  )
  const target = quotePosixShell(joinRemotePath(host, directory, CONIDIAD_BUILD_TARGET_FILENAME))
  return (
    // One compound command: launch chains it with && after cd.
    `if [ -x ${standalone} ]; then conidiad_runtime=${standalone}; conidiad_runtime_flags=; ` +
    `elif [ -e ${nodeMarker} ]; then ${conidiadNodeSlotRuntimeCommand(host, directory)}` +
    `conidiad_runtime_flags=${quotePosixShell(CONIDIAD_PINNED_NODE_FLAGS)}; ` +
    `elif [ -e ${target} ] || [ -e ${runtime} ]; then ` +
    `[ -x ${runtime} ] || exit 78; conidiad_runtime=${runtime}; conidiad_runtime_flags=; ` +
    `else conidiad_runtime=${quotePosixShell(legacyNodePath)}; conidiad_runtime_flags=; fi`
  )
}
