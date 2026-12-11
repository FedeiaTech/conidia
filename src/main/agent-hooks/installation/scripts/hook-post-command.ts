import type { AgentHookSource } from '../../../../shared/agent-hook-listener/transport/agent-hook-relay'
import { CONIDIA_HOOK_RAW_JSON_TRANSPORT } from '../../../../shared/agent-hook-listener/configuration/agent-hook-types'
import { AGENT_HOOK_METADATA_CACHE_DIR } from '../../../../shared/agent-hook-listener/transport/agent-hook-spool'
import {
  escapeCurlConfigValueLines,
  posixCurlCommand,
  resolveCurlFdLine,
  resolveEndpointCurlConfigLines
} from './posix-hook-curl-config'

export {
  buildPosixFormHookPostCommand,
  posixCurlCommand,
  type PosixFormHookPostOptions
} from './posix-hook-curl-config'

const PACK_HOOK_METADATA = `printf '%s\\037%s\\037%s\\037%s\\037%s\\037%s' "$CONIDIA_PANE_KEY" "$CONIDIA_TAB_ID" "$CONIDIA_AGENT_LAUNCH_TOKEN" "$CONIDIA_WORKTREE_ID" "$CONIDIA_AGENT_HOOK_ENV" "$CONIDIA_AGENT_HOOK_VERSION" | base64 | tr -d '\\n'`

/** Defines the pane's file in the endpoint's metadata cache: `conidia_hook_cache_file` names it,
 *  `conidia_hook_cache_read` reads its two lines (packed header, agent process) and `conidia_hook_cache_write`
 *  replaces it; and `conidia_hook_pack_metadata`, which reuses the packed header and sibling `.curl` config
 *  while every input matches. */
export function buildPosixHookMetadataCacheLines(): string[] {
  return [
    'conidia_hook_cache_file() {',
    '  conidia_hook_cache_path=',
    // A stale variable must not create state for an absent Conidia installation.
    '  [ -r "${CONIDIA_AGENT_HOOK_ENDPOINT:-}" ] || return 1',
    '  conidia_hook_cache_id=$CONIDIA_PANE_KEY',
    // Name it like the spool file, which may sit on a Windows drive under WSL.
    '  while :; do case "$conidia_hook_cache_id" in *[/:]*) conidia_hook_cache_id="${conidia_hook_cache_id%%[/:]*}_${conidia_hook_cache_id#*[/:]}" ;; *) break ;; esac; done',
    `  conidia_hook_cache_path="\${CONIDIA_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_METADATA_CACHE_DIR}/pane-$conidia_hook_cache_id"`,
    '}',
    // Older scripts read only the first line, and rewrite the file without the second.
    'conidia_hook_cache_read() {',
    '  conidia_hook_cache_line= conidia_hook_cache_agent=',
    '  [ -r "$conidia_hook_cache_path" ] || return 0',
    '  { IFS= read -r conidia_hook_cache_line; IFS= read -r conidia_hook_cache_agent; } 2>/dev/null < "$conidia_hook_cache_path"',
    '}',
    'conidia_hook_cache_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 0',
    '  umask 077',
    // Rename so a concurrent event never reads half a line; a failed write must not leave the old lines.
    // `true`, not `:`: a failed redirect on a special builtin exits a POSIX shell.
    `  printf '%s\\n' "$2" \${3:+"$3"} 2>/dev/null > "$1.$$" && mv -f "$1.$$" "$1" 2>/dev/null || { true 2>/dev/null > "$1"; [ ! -e "$1.$$" ] || rm -f "$1.$$" 2>/dev/null; }`,
    '}',
    'conidia_hook_meta_curl_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 1',
    '  umask 077',
    // Keep packed metadata (which embeds launchToken) in an owner-only curl config off argv.
    `  printf 'header = "X-Conidia-Agent-Hook-Meta: %s"\\n' "$2" 2>/dev/null > "$1.curl.$$" && mv -f "$1.curl.$$" "$1.curl" 2>/dev/null || { rm -f "$1.curl" "$1.curl.$$" 2>/dev/null; return 1; }`,
    '}',
    'conidia_hook_pack_metadata() {',
    // Length prefixes keep different inputs from forming the same key.
    '  conidia_hook_meta_key="${#CONIDIA_PANE_KEY}:$CONIDIA_PANE_KEY ${#CONIDIA_TAB_ID}:$CONIDIA_TAB_ID ${#CONIDIA_AGENT_LAUNCH_TOKEN}:$CONIDIA_AGENT_LAUNCH_TOKEN ${#CONIDIA_WORKTREE_ID}:$CONIDIA_WORKTREE_ID ${#CONIDIA_AGENT_HOOK_ENV}:$CONIDIA_AGENT_HOOK_ENV ${#CONIDIA_AGENT_HOOK_VERSION}:$CONIDIA_AGENT_HOOK_VERSION"',
    '  conidia_hook_meta_file= conidia_hook_meta_curl= conidia_hook_cache_agent=',
    '  if conidia_hook_cache_file; then',
    '    conidia_hook_meta_file=$conidia_hook_cache_path',
    '    conidia_hook_cache_read',
    '    conidia_hook_metadata=${conidia_hook_cache_line%% *}',
    '    if [ -n "$conidia_hook_metadata" ] && [ "${conidia_hook_cache_line#* }" = "$conidia_hook_meta_key" ]; then',
    '      conidia_hook_meta_curl_line=',
    '      [ ! -r "$conidia_hook_meta_file.curl" ] || { IFS= read -r conidia_hook_meta_curl_line; } 2>/dev/null < "$conidia_hook_meta_file.curl"',
    '      if [ "$conidia_hook_meta_curl_line" = "header = \\"X-Conidia-Agent-Hook-Meta: $conidia_hook_metadata\\"" ] || conidia_hook_meta_curl_write "$conidia_hook_meta_file" "$conidia_hook_metadata"; then',
    '        conidia_hook_meta_curl="$conidia_hook_meta_file.curl"',
    '      fi',
    '      return 0',
    '    fi',
    '  fi',
    `  conidia_hook_metadata=$(${PACK_HOOK_METADATA}) && [ -n "$conidia_hook_metadata" ] || return 1`,
    '  if [ -n "$conidia_hook_meta_file" ]; then',
    // Write .curl before the cache key so a concurrent hit on the new key never observes an older .curl.
    '    if conidia_hook_meta_curl_write "$conidia_hook_meta_file" "$conidia_hook_metadata"; then',
    '      conidia_hook_meta_curl="$conidia_hook_meta_file.curl"',
    '    fi',
    '    conidia_hook_cache_write "$conidia_hook_meta_file" "$conidia_hook_metadata $conidia_hook_meta_key" "$conidia_hook_cache_agent"',
    '  fi',
    '  return 0',
    '}'
  ]
}

type PosixAgentHookPostOptions = {
  curlCommand?: string
  indent?: string
  decisionHeaderVar?: string
  /** Take the header from `buildPosixHookMetadataCacheLines` instead of packing it every event. */
  cachedMetadata?: boolean
  /** Convert -K config paths via wslpath when curlCommand may resolve to Windows curl.exe under WSL. */
  windowsCurlFallback?: boolean
}

export function buildPosixAgentHookPostCommand(
  source: AgentHookSource,
  options: PosixAgentHookPostOptions = {}
): string[] {
  const rawCurlCommand = options.curlCommand ?? 'curl'
  const curlCommand = posixCurlCommand(rawCurlCommand)
  const indent = options.indent ?? '  '
  // Only Claude's and Codex's scripts capture this; the host checks the attachment before trusting it.
  const tmux = source === 'claude' || source === 'codex'
  // Names the decision format the script prints; absent, Conidia never waits on plugins.
  const decisionLine = options.decisionHeaderVar
    ? `-H "X-Conidia-Hook-Decision: \${${options.decisionHeaderVar}:-}" \\`
    : null
  const url = `"http://127.0.0.1:\${CONIDIA_AGENT_HOOK_PORT}/hook/${source}"`
  const packMetadata = options.cachedMetadata
    ? ['  conidia_hook_pack_metadata && {']
    : [`  conidia_hook_metadata=$(${PACK_HOOK_METADATA}) &&`, '  [ -n "$conidia_hook_metadata" ] && {']

  const rawJsonInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/json" \\`,
    `${lineIndent}${indent}-H "X-Conidia-Agent-Hook-Meta-Encoding: base64" \\`,
    `${lineIndent}${indent}-H "X-Conidia-Agent-Process: \${conidia_agent_process:-}" \\`,
    ...(tmux ? [`${lineIndent}${indent}-H "X-Conidia-Tmux-Pane: \${conidia_tmux_pane:-}" \\`] : []),
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-binary @-${suffix}`
  ]

  const formInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/x-www-form-urlencoded" \\`,
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-urlencode "paneKey=\${CONIDIA_PANE_KEY}" \\`,
    `${lineIndent}${indent}--data-urlencode "tabId=\${CONIDIA_TAB_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "worktreeId=\${CONIDIA_WORKTREE_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "env=\${CONIDIA_AGENT_HOOK_ENV}" \\`,
    `${lineIndent}${indent}--data-urlencode "version=\${CONIDIA_AGENT_HOOK_VERSION}" \\`,
    `${lineIndent}${indent}--data-urlencode "agentProcess=\${conidia_agent_process:-}" \\`,
    ...(tmux ? [`${lineIndent}${indent}--data-urlencode "tmuxPane=\${conidia_tmux_pane:-}" \\`] : []),
    `${lineIndent}${indent}--data-urlencode "payload@-"${suffix}`
  ]

  const rawJsonWindowsBranch = options.windowsCurlFallback
    ? [
        `    case ${rawCurlCommand} in`,
        '      (*.exe)',
        '        conidia_win_tok_cfg= conidia_win_meta_cfg= conidia_win_tmp_cfg=',
        '        [ -z "$conidia_hook_token_cfg" ] || conidia_win_tok_cfg=$(wslpath -w "$conidia_hook_token_cfg" 2>/dev/null || true)',
        '        [ -z "${conidia_hook_meta_curl:-}" ] || [ ! -r "$conidia_hook_meta_curl" ] || conidia_win_meta_cfg=$(wslpath -w "$conidia_hook_meta_curl" 2>/dev/null || true)',
        '        if [ -n "$conidia_win_tok_cfg" ] && [ -n "$conidia_win_meta_cfg" ]; then',
        ...rawJsonInvoke(['-K "$conidia_win_tok_cfg"', '-K "$conidia_win_meta_cfg"'], '          '),
        '        else',
        ...escapeCurlConfigValueLines('conidia_curl_tok', '"$CONIDIA_AGENT_HOOK_TOKEN"', '          '),
        '          umask 077',
        '          conidia_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.conidia-hook-curl.XXXXXX" 2>/dev/null) &&',
        `          printf 'header = "X-Conidia-Agent-Hook-Token: %s"\\nheader = "X-Conidia-Agent-Hook-Meta: %s"\\n' "$conidia_curl_tok" "$conidia_hook_metadata" > "$conidia_win_tmp_cfg" 2>/dev/null &&`,
        '          conidia_win_tmp_path=$(wslpath -w "$conidia_win_tmp_cfg" 2>/dev/null) &&',
        ...rawJsonInvoke(['-K "$conidia_win_tmp_path"'], '          '),
        '          conidia_win_rc=$?',
        '          [ -z "$conidia_win_tmp_cfg" ] || rm -f "$conidia_win_tmp_cfg" 2>/dev/null || :',
        '          (exit "$conidia_win_rc")',
        '        fi',
        '        ;;',
        '      (*)'
      ]
    : []

  const rawJsonPosixIndent = options.windowsCurlFallback ? '        ' : '    '
  const rawJsonPosixBody = options.cachedMetadata
    ? [
        `${rawJsonPosixIndent}if [ -n "$conidia_hook_token_cfg" ] && [ -n "\${conidia_hook_meta_curl:-}" ] && [ -r "$conidia_hook_meta_curl" ]; then`,
        ...rawJsonInvoke(
          ['-K "$conidia_hook_token_cfg"', '-K "$conidia_hook_meta_curl"'],
          `${rawJsonPosixIndent}  `
        ),
        `${rawJsonPosixIndent}else`,
        resolveCurlFdLine(`${rawJsonPosixIndent}  `),
        ...escapeCurlConfigValueLines(
          'conidia_curl_tok',
          '"$CONIDIA_AGENT_HOOK_TOKEN"',
          `${rawJsonPosixIndent}  `
        ),
        ...rawJsonInvoke(
          ['-K "$conidia_curl_fd"'],
          `${rawJsonPosixIndent}  `,
          `printf 'header = "X-Conidia-Agent-Hook-Token: %s"\\nheader = "X-Conidia-Agent-Hook-Meta: %s"\\n' "$conidia_curl_tok" "$conidia_hook_metadata" | { `,
          '; } 3<&0'
        ),
        `${rawJsonPosixIndent}fi`
      ]
    : [
        resolveCurlFdLine(rawJsonPosixIndent),
        ...escapeCurlConfigValueLines(
          'conidia_curl_tok',
          '"$CONIDIA_AGENT_HOOK_TOKEN"',
          rawJsonPosixIndent
        ),
        ...rawJsonInvoke(
          ['-K "$conidia_curl_fd"'],
          rawJsonPosixIndent,
          `printf 'header = "X-Conidia-Agent-Hook-Token: %s"\\nheader = "X-Conidia-Agent-Hook-Meta: %s"\\n' "$conidia_curl_tok" "$conidia_hook_metadata" | { `,
          '; } 3<&0'
        )
      ]

  const formWindowsBranch = options.windowsCurlFallback
    ? [
        `  case ${rawCurlCommand} in`,
        '    (*.exe)',
        ...escapeCurlConfigValueLines('conidia_curl_tok', '"$CONIDIA_AGENT_HOOK_TOKEN"', '      '),
        ...escapeCurlConfigValueLines(
          'conidia_curl_launch',
          '"${CONIDIA_AGENT_LAUNCH_TOKEN:-}"',
          '      '
        ),
        '      umask 077',
        '      conidia_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.conidia-hook-curl.XXXXXX" 2>/dev/null) &&',
        `      printf 'header = "X-Conidia-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$conidia_curl_tok" "$conidia_curl_launch" > "$conidia_win_tmp_cfg" 2>/dev/null &&`,
        '      conidia_win_tmp_path=$(wslpath -w "$conidia_win_tmp_cfg" 2>/dev/null) &&',
        ...formInvoke(['-K "$conidia_win_tmp_path"'], '      '),
        '      conidia_win_rc=$?',
        '      [ -z "$conidia_win_tmp_cfg" ] || rm -f "$conidia_win_tmp_cfg" 2>/dev/null || :',
        '      (exit "$conidia_win_rc")',
        '      ;;',
        '    (*)'
      ]
    : []

  const formPosixIndent = options.windowsCurlFallback ? '      ' : '  '
  const formPosixBody = [
    resolveCurlFdLine(formPosixIndent),
    ...escapeCurlConfigValueLines('conidia_curl_tok', '"$CONIDIA_AGENT_HOOK_TOKEN"', formPosixIndent),
    ...escapeCurlConfigValueLines(
      'conidia_curl_launch',
      '"${CONIDIA_AGENT_LAUNCH_TOKEN:-}"',
      formPosixIndent
    ),
    ...formInvoke(
      ['-K "$conidia_curl_fd"'],
      formPosixIndent,
      `printf 'header = "X-Conidia-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$conidia_curl_tok" "$conidia_curl_launch" | { `,
      '; } 3<&0'
    )
  ]

  return [
    `if [ "\${CONIDIA_AGENT_HOOK_TRANSPORT:-}" = "${CONIDIA_HOOK_RAW_JSON_TRANSPORT}" ] && command -v base64 >/dev/null 2>&1 && command -v tr >/dev/null 2>&1; then`,
    ...packMetadata,
    ...(options.cachedMetadata || options.windowsCurlFallback
      ? resolveEndpointCurlConfigLines('    ')
      : []),
    ...rawJsonWindowsBranch,
    ...rawJsonPosixBody,
    ...(options.windowsCurlFallback ? ['        ;;', '    esac'] : []),
    '  }',
    'else',
    ...formWindowsBranch,
    ...formPosixBody,
    ...(options.windowsCurlFallback ? ['      ;;', '  esac'] : []),
    'fi'
  ]
}
