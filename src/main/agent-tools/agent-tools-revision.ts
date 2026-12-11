// Which version of an agent's tools a chat launched with, so a chat whose tools changed starts again at
// its next turn. A revision is an opaque digest; the epoch counts this host's own tool writes and
// finished sign-ins per agent folder (a login outside this Conidia shows only through the file).
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

const epochs = new Map<string, number>()

const key = (folder: string): string => resolve(folder)

export function agentToolsEpoch(folder: string): number {
  return epochs.get(key(folder)) ?? 0
}

/** After a tools write or a sign-in that finished; never for one still pending or failed. */
export function advanceAgentToolsEpoch(folder: string): void {
  epochs.set(key(folder), agentToolsEpoch(folder) + 1)
}

export function forgetAgentToolsEpoch(folder: string): void {
  epochs.delete(key(folder))
}

/** `version` is the tools file's own digest, never the saved values themselves. */
export function agentToolsRevision(version: string, epoch: number): string {
  return createHash('sha256').update(`${version}\0${epoch}`).digest('hex')
}

/** What a launch read, from one snapshot, for the chat's later comparisons. */
export type AgentLaunchedTools = { folder: string; revision: string; epoch: number }
