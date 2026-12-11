import type { AgentHookSource } from '../../../../shared/agent-hook-listener/transport/agent-hook-relay'

/** Extra form lines precede payload@- and must end with ` ^`. */
export function buildWindowsAgentHookPostCommand(
  source: AgentHookSource | { delayedExpansion: AgentHookSource; stdinFile?: string },
  extraFormLines: readonly string[] = []
): string {
  const delayed = typeof source === 'object'
  const delimiter = delayed ? '!' : '%'
  const sourceName = delayed ? source.delayedExpansion : source
  const stdinPrefix = delayed && source.stdinFile ? `<"${source.stdinFile}" ` : ''
  const env = (name: string): string => `${delimiter}${name}${delimiter}`
  const invoke = (authArg: string): string =>
    [
      `  ${stdinPrefix}"${env('SystemRoot')}\\System32\\curl.exe" -sS -X POST "http://127.0.0.1:${env('CONIDIA_AGENT_HOOK_PORT')}/hook/${sourceName}" ^`,
      '    --connect-timeout 0.5 --max-time 1.5 ^',
      '    -H "Content-Type: application/x-www-form-urlencoded" ^',
      `    ${authArg} ^`,
      `    --data-urlencode "paneKey=${env('CONIDIA_PANE_KEY')}" ^`,
      `    --data-urlencode "tabId=${env('CONIDIA_TAB_ID')}" ^`,
      `    --data-urlencode "launchToken=${env('CONIDIA_AGENT_LAUNCH_TOKEN')}" ^`,
      `    --data-urlencode "worktreeId=${env('CONIDIA_WORKTREE_ID')}" ^`,
      `    --data-urlencode "env=${env('CONIDIA_AGENT_HOOK_ENV')}" ^`,
      `    --data-urlencode "version=${env('CONIDIA_AGENT_HOOK_VERSION')}" ^`,
      ...extraFormLines.map((line) => `  ${line}`),
      '    --data-urlencode "payload@-" >nul 2>nul'
    ].join('\r\n')
  // Avoid PowerShell startup; qualify curl to prevent repo-local payload interception.
  return [
    'set "CONIDIA_HOOK_CURL_CFG="',
    `if defined CONIDIA_AGENT_HOOK_CURL_CONFIG if exist "${env('CONIDIA_AGENT_HOOK_CURL_CONFIG')}" set "CONIDIA_HOOK_CURL_CFG=${env('CONIDIA_AGENT_HOOK_CURL_CONFIG')}"`,
    'if defined CONIDIA_HOOK_CURL_CFG (',
    invoke(`-K "${env('CONIDIA_HOOK_CURL_CFG')}"`),
    ') else (',
    invoke(`-H "X-Conidia-Agent-Hook-Token: ${env('CONIDIA_AGENT_HOOK_TOKEN')}"`),
    ')'
  ].join('\r\n')
}

// curl.exe avoids PowerShell startup and code-page corruption of UTF-8 payloads.
export function buildWindowsAgentHookCurlPostCommand(source: AgentHookSource): string {
  const invoke = (authArg: string): string =>
    [
      '  "%SystemRoot%\\System32\\curl.exe" -sS -X POST',
      `"http://127.0.0.1:%CONIDIA_AGENT_HOOK_PORT%/hook/${source}"`,
      '--connect-timeout 0.5 --max-time 1.5',
      '-H "Content-Type: application/x-www-form-urlencoded"',
      authArg,
      '--data-urlencode "paneKey=%CONIDIA_PANE_KEY%"',
      '--data-urlencode "tabId=%CONIDIA_TAB_ID%"',
      '--data-urlencode "launchToken=%CONIDIA_AGENT_LAUNCH_TOKEN%"',
      '--data-urlencode "worktreeId=%CONIDIA_WORKTREE_ID%"',
      '--data-urlencode "env=%CONIDIA_AGENT_HOOK_ENV%"',
      '--data-urlencode "version=%CONIDIA_AGENT_HOOK_VERSION%"',
      '--data-urlencode "payload@-"',
      '>nul 2>&1'
    ].join(' ')
  return [
    'set "CONIDIA_HOOK_CURL_CFG="',
    'if defined CONIDIA_AGENT_HOOK_CURL_CONFIG if exist "%CONIDIA_AGENT_HOOK_CURL_CONFIG%" set "CONIDIA_HOOK_CURL_CFG=%CONIDIA_AGENT_HOOK_CURL_CONFIG%"',
    'if defined CONIDIA_HOOK_CURL_CFG (',
    invoke('-K "%CONIDIA_HOOK_CURL_CFG%"'),
    ') else (',
    invoke('-H "X-Conidia-Agent-Hook-Token: %CONIDIA_AGENT_HOOK_TOKEN%"'),
    ')'
  ].join('\r\n')
}
