import { join } from 'node:path'
import { hashConidiadLauncher } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-build-identity'
import { CONIDIAD_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/conidiad-distribution/conidiad-artifacts'

export function computeLocalConidiadBuildHash(localConidiadDir: string): string {
  return hashConidiadLauncher(join(localConidiadDir, CONIDIAD_LAUNCHER_FILENAME))
}
