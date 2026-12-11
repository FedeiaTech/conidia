import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { CONIDIA_AGENT_HOOKS_DISABLED_ENV } from '../../shared/agent-hook-listener/transport/agent-hook-suppression-env'
import { buildPosixScrubSafeEnvRestoreLines } from '../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { buildWindowsAgentHookPostCommand } from '../agent-hooks/installation/commands/windows-agent-hook-post-command'
import {
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  buildPosixHookPayloadCapture,
  buildPosixHookSpoolLines,
  buildWindowsHookEnvironmentGuardLines
} from '../agent-hooks/installation/scripts/hook-stdin-contract'

export type CommandCodeManagedScriptTarget = 'local' | 'posix'

export function buildCommandCodeManagedScript(
  target: CommandCodeManagedScriptTarget = 'local'
): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      'setlocal DisableDelayedExpansion',
      `if "%${CONIDIA_AGENT_HOOKS_DISABLED_ENV}%"=="1" exit /b 0`,
      // The pane may still carry a port and token from before Conidia restarted.
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      'if "%CONIDIA_AGENT_HOOK_TOKEN%"=="" if not "%CONIDIA_AGENT_HOOK_PORT%"=="" call :sourceEndpointByPort',
      ...buildWindowsHookEnvironmentGuardLines(),
      buildWindowsAgentHookPostCommand('command-code'),
      'exit /b 0',
      ':sourceEndpointByPort',
      'if not defined APPDATA exit /b 0',
      // CALL reparses arguments, so pass paths through variables and read the port without a child cmd.
      'set "CONIDIA_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\conidia-dev\\agent-hooks"',
      'call :scanEndpointDir',
      // Per-worktree profiles live one level down; FOR /R needs a literal root.
      'if not defined CONIDIA_AGENT_HOOK_TOKEN if exist "%APPDATA%\\conidia-dev-wt" for /d %%D in ("%APPDATA%\\conidia-dev-wt\\*") do (',
      '  set "CONIDIA_COMMAND_CODE_ENDPOINT_DIR=%%~fD\\agent-hooks"',
      '  call :scanEndpointDir',
      ')',
      'set "CONIDIA_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\conidia\\agent-hooks"',
      'call :scanEndpointDir',
      'exit /b 0',
      ':scanEndpointDir',
      'if defined CONIDIA_AGENT_HOOK_TOKEN exit /b 0',
      'if exist "%CONIDIA_COMMAND_CODE_ENDPOINT_DIR%" for /r "%CONIDIA_COMMAND_CODE_ENDPOINT_DIR%" %%F in (endpoint.cmd) do if exist "%%~fF" (',
      '  set "CONIDIA_COMMAND_CODE_ENDPOINT_FILE=%%~fF"',
      // A candidate can be locked or disappear between enumeration and FOR /F.
      '  call :maybeSourceEndpoint 2>nul',
      ')',
      'exit /b 0',
      ':maybeSourceEndpoint',
      'if defined CONIDIA_AGENT_HOOK_TOKEN exit /b 0',
      'for /f "usebackq tokens=1,* delims==" %%K in ("%CONIDIA_COMMAND_CODE_ENDPOINT_FILE%") do if "%%K"=="set CONIDIA_AGENT_HOOK_PORT" if "%%L"=="%CONIDIA_AGENT_HOOK_PORT%" call "%%CONIDIA_COMMAND_CODE_ENDPOINT_FILE%%" 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    // Command Code strips TOKEN-named variables from hook env; pane identity survives.
    ...buildPosixScrubSafeEnvRestoreLines(),
    ...buildPosixHookPayloadCapture(),
    `if [ "\${${CONIDIA_AGENT_HOOKS_DISABLED_ENV}:-}" = 1 ]; then exit 0; fi`,
    ...buildPosixHookSpoolLines('command-code'),
    '__conidia_read_ancestor_var() {',
    '  __conidia_name="$1"',
    '  __conidia_pid="${PPID:-}"',
    '  while [ -n "$__conidia_pid" ] && [ "$__conidia_pid" != "0" ] && [ "$__conidia_pid" != "1" ]; do',
    '    __conidia_env=""',
    '    if [ -r "/proc/$__conidia_pid/environ" ]; then',
    '      __conidia_env=$(tr "\\000" "\\n" < "/proc/$__conidia_pid/environ" 2>/dev/null)',
    '    fi',
    '    if [ -z "$__conidia_env" ]; then',
    '      __conidia_env=$(ps eww -p "$__conidia_pid" -o command= 2>/dev/null | tr " " "\\n")',
    '    fi',
    // A scrubbed hook may recover identity, but must never cross a background launch.
    `    if printf '%s\\n' "$__conidia_env" | grep -qx '${CONIDIA_AGENT_HOOKS_DISABLED_ENV}=1'; then return 1; fi`,
    '    __conidia_value=$(printf "%s\\n" "$__conidia_env" | sed -n "s/^${__conidia_name}=//p" | head -n 1)',
    '    if [ -n "$__conidia_value" ]; then',
    '      printf "%s\\n" "$__conidia_value"',
    '      return 0',
    '    fi',
    '    __conidia_pid=$(ps -o ppid= -p "$__conidia_pid" 2>/dev/null | tr -d " ")',
    '  done',
    '  return 1',
    '}',
    '__conidia_fill_token_from_ancestor() {',
    '  __conidia_value=$(__conidia_read_ancestor_var CONIDIA_AGENT_HOOK_TOKEN) || return 0',
    '  [ -n "$__conidia_value" ] && export "CONIDIA_AGENT_HOOK_TOKEN=$__conidia_value"',
    '}',
    '__conidia_endpoint_value() {',
    '  __conidia_endpoint_name="$1"',
    '  __conidia_endpoint_path="$2"',
    '  sed -n "s/^${__conidia_endpoint_name}=//p" "$__conidia_endpoint_path" 2>/dev/null | head -n 1',
    '}',
    '__conidia_fill_from_endpoint_file() {',
    '  __conidia_endpoint_path="$1"',
    '  [ -r "$__conidia_endpoint_path" ] || return 0',
    '  __conidia_endpoint_port=$(__conidia_endpoint_value CONIDIA_AGENT_HOOK_PORT "$__conidia_endpoint_path")',
    '  if [ -n "${CONIDIA_AGENT_HOOK_PORT:-}" ] && [ -n "$__conidia_endpoint_port" ] && [ "$__conidia_endpoint_port" != "$CONIDIA_AGENT_HOOK_PORT" ]; then',
    '    if [ "$__conidia_endpoint_path" = "${CONIDIA_AGENT_HOOK_ENDPOINT:-}" ]; then CONIDIA_AGENT_HOOK_ENDPOINT=; fi',
    '    return 0',
    '  fi',
    '  for __conidia_endpoint_name in CONIDIA_AGENT_HOOK_PORT CONIDIA_AGENT_HOOK_TOKEN CONIDIA_AGENT_HOOK_ENV CONIDIA_AGENT_HOOK_VERSION; do',
    '    eval "__conidia_current=\\${$__conidia_endpoint_name:-}"',
    '    [ -z "$__conidia_current" ] || continue',
    '    __conidia_endpoint_value=$(__conidia_endpoint_value "$__conidia_endpoint_name" "$__conidia_endpoint_path")',
    '    [ -n "$__conidia_endpoint_value" ] && export "$__conidia_endpoint_name=$__conidia_endpoint_value"',
    '  done',
    '}',
    'if [ -n "$CONIDIA_AGENT_HOOK_ENDPOINT" ] && [ -r "$CONIDIA_AGENT_HOOK_ENDPOINT" ]; then',
    '  __conidia_fill_from_endpoint_file "$CONIDIA_AGENT_HOOK_ENDPOINT"',
    'fi',
    '# Recover stripped token metadata by matching the preserved loopback port.',
    'if [ -z "$CONIDIA_AGENT_HOOK_TOKEN" ] && [ -n "$CONIDIA_AGENT_HOOK_PORT" ]; then',
    '  for endpoint in \\',
    '    "$HOME/Library/Application Support/conidia-dev/agent-hooks"/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/conidia-dev/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/conidia-dev/agent-hooks"/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/conidia-dev/agent-hooks/endpoint.env" \\',
    '    "$HOME/Library/Application Support/conidia-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/conidia-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/conidia/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/conidia/agent-hooks/endpoint.env"; do',
    '    [ -r "$endpoint" ] || continue',
    '    endpoint_port=$(sed -n "s/^CONIDIA_AGENT_HOOK_PORT=//p" "$endpoint" | head -n 1)',
    '    if [ "$endpoint_port" = "$CONIDIA_AGENT_HOOK_PORT" ]; then',
    '      __conidia_fill_from_endpoint_file "$endpoint"',
    '      CONIDIA_AGENT_HOOK_ENDPOINT="$endpoint"',
    '      break',
    '    fi',
    '  done',
    'fi',
    // Last resort for hosts without an endpoint file: read only the token from the parent TUI.
    'if [ -z "$CONIDIA_AGENT_HOOK_TOKEN" ] && [ -n "$CONIDIA_PANE_KEY" ] && [ -n "$CONIDIA_AGENT_HOOK_PORT" ]; then',
    '  CONIDIA_AGENT_HOOK_ENDPOINT=',
    '  __conidia_fill_token_from_ancestor',
    'fi',
    'if [ -z "$CONIDIA_AGENT_HOOK_PORT" ] || [ -z "$CONIDIA_AGENT_HOOK_TOKEN" ] || [ -z "$CONIDIA_PANE_KEY" ]; then',
    '  spool_hook_event',
    '  exit 0',
    'fi',
    // Bound stalled posts and keep payloads and tokens off curl argv.
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/command-code',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${CONIDIA_PANE_KEY}',
        'tabId=${CONIDIA_TAB_ID}',
        'worktreeId=${CONIDIA_WORKTREE_ID}',
        'env=${CONIDIA_AGENT_HOOK_ENV}',
        'version=${CONIDIA_AGENT_HOOK_VERSION}'
      ],
      suffix: ' >/dev/null 2>&1 || spool_hook_event'
    }),
    'exit 0',
    ''
  ].join('\n')
}
