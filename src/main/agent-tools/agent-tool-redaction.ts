import type { AgentToolProblem, AgentToolServer } from '../../shared/agent-tools'

/** The servers' saved values, each once, longest first so a value inside another leaves no part. */
function agentToolSecrets(servers: readonly AgentToolServer[]): string[] {
  const values = servers.flatMap((server) =>
    Object.values(('url' in server ? server.headers : server.env) ?? {})
  )
  return [...new Set(values.filter(Boolean))].sort((a, b) => b.length - a.length)
}

const redacted = (text: string, secrets: readonly string[]): string =>
  secrets.reduce((value, secret) => value.split(secret).join('[redacted]'), text)

export function redactAgentToolText(text: string, servers: readonly AgentToolServer[]): string {
  return redacted(text, agentToolSecrets(servers))
}

export function redactAgentToolProblems(
  problems: Map<string, AgentToolProblem>,
  servers: readonly AgentToolServer[]
): Record<string, AgentToolProblem> {
  let secrets: string[] | undefined
  return Object.fromEntries(
    [...problems].map(([name, problem]) => [
      name,
      problem.detail
        ? { ...problem, detail: redacted(problem.detail, (secrets ??= agentToolSecrets(servers))) }
        : problem
    ])
  )
}
