import { homedir } from 'node:os'
import { join } from 'node:path'

// Parallel Conidia instances must share one user-wide script path.
export function getSharedManagedScriptPath(scriptFileName: string): string {
  return join(homedir(), '.conidia', 'agent-hooks', scriptFileName)
}
