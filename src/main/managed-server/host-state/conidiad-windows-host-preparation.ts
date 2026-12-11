// Stage pinned Node and a content-addressed host script so Windows operations share verified bytes without replacing running clients' code.
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { ensureRemoteConidiadNodeRuntime } from '../install/conidiad-remote-node-runtime'
import {
  installConidiadWindowsHostScript,
  conidiadRemoteBaseDir
} from '../install/conidiad-remote-windows-node'
import { materializeNodeRuntimeArchive } from '../../node-runtime/pinned-runtime-materializer'
import type { ConidiadHostTransport } from '../install/conidiad-host-transport'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

export async function prepareWindowsConidiadHost(options: {
  conn: ConidiadHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  serverTarget: NodeRuntimeTarget
  signal?: AbortSignal
}): Promise<void> {
  const baseDir = conidiadRemoteBaseDir(options.host, options.remoteHome)
  await ensureRemoteConidiadNodeRuntime({
    conn: options.conn,
    host: options.host,
    // The runtime store is a sibling of slots; only this synthetic slot's parent is used.
    slotDir: joinRemotePath(options.host, baseDir, 'conidiad-host'),
    target: options.serverTarget,
    archivePath: () =>
      materializeNodeRuntimeArchive(
        options.serverTarget,
        join(getAppEnvironment().getPath('userData'), 'conidiad-artifacts'),
        { signal: options.signal }
      ),
    signal: options.signal
  })
  await installConidiadWindowsHostScript(options, baseDir)
}
