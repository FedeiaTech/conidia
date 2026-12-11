import { CONIDIAD_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { execConidiadRemote, type ConidiadRemoteExecTarget } from './conidiad-remote-runtime-control'
import { conidiadWindowsSlotOpCommand } from './conidiad-remote-windows-node'
import { CONIDIAD_BUILD_HASH_MARKER as BUILD_HASH_MARKER } from '../host-state/conidiad-windows-host-script'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

export async function readRemoteConidiadBuildHash(
  target: ConidiadRemoteExecTarget,
  remoteInstallDir: string
): Promise<string> {
  const output = await execConidiadRemote(
    target,
    remoteConidiadBuildHashCommand(target.host, remoteInstallDir)
  )
  const match = output.match(new RegExp(`${BUILD_HASH_MARKER}\\s+([a-fA-F0-9]{16})`, 'u'))
  if (!match?.[1]) {
    throw new Error('Could not verify the installed conidiad build hash.')
  }
  return match[1].toLowerCase()
}

export function remoteConidiadBuildHashCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  if (isWindowsRemoteHost(host)) {
    return conidiadWindowsSlotOpCommand(host, remoteInstallDir, 'build-hash', [
      joinRemotePath(host, remoteInstallDir, CONIDIAD_LAUNCHER_FILENAME)
    ])
  }
  const standalonePath = quotePosixShell(joinRemotePath(host, remoteInstallDir, 'conidiad'))
  const path = quotePosixShell(joinRemotePath(host, remoteInstallDir, CONIDIAD_LAUNCHER_FILENAME))
  // GNU/BusyBox provide sha256sum, macOS shasum; both print the digest first.
  return [
    `if [ -f ${standalonePath} ] && [ -r ${standalonePath} ]; then conidia_target=${standalonePath};`,
    `elif [ -f ${path} ] && [ -r ${path} ]; then conidia_target=${path}; else exit 1; fi;`,
    `conidia_hash=$(if command -v sha256sum >/dev/null 2>&1; then sha256sum "$conidia_target" | awk '{print $1}';`,
    `elif command -v shasum >/dev/null 2>&1; then shasum -a 256 "$conidia_target" | awk '{print $1}'; fi);`,
    `case "$conidia_hash" in [0-9a-fA-F][0-9a-fA-F]*) printf '%s %.16s\\n' ${quotePosixShell(BUILD_HASH_MARKER)} "$conidia_hash";; esac`
  ].join(' ')
}
