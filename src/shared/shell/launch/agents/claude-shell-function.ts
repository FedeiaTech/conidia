import {
  CONIDIA_IMAGE_PROTOCOL_ENV,
  CONIDIA_IMAGE_PROTOCOL_VALUE
} from '../../../terminal/images/terminal-image-protocol'
import {
  CLAUDE_HOOK_PLUGIN_DIR_ENV,
  CLAUDE_MANAGED_HOOK_COMMAND_PATTERN
} from '../../../agent-hook-listener/providers/claude/claude-hook-plugin'

/** Re-read account selection on every launch in Conidia-routed panes with a real claude binary. Missing/empty pointer restores the user’s config; another pane override wins. Create account homes without a login silently and preserve Anthropic auth. Refuse nonabsolute pointers rather than run under the wrong account. */
export function getPosixClaudeShellFunction(): string {
  return `__conidia_claude_binary="$(unalias claude 2>/dev/null || :; command -v claude 2>/dev/null || :)"
# Why typeset -f: a user's own claude function wins; command -v prints its bare name, which -x tests against the cwd.
if ! typeset -f claude >/dev/null 2>&1 && [[ -n "\${__conidia_claude_binary:-}" && -x "\${__conidia_claude_binary}" ]] &&
   [[ -n "\${CONIDIA_CLAUDE_PROFILE_POINTER:-}" || -n "\${${CLAUDE_HOOK_PLUGIN_DIR_ENV}:-}" || "\${${CONIDIA_IMAGE_PROTOCOL_ENV}:-}" == '${CONIDIA_IMAGE_PROTOCOL_VALUE}' ]]; then
  # Why: a config folder Conidia never hooked gets Conidia's hooks from its plugin; one already carrying them would post twice.
  function __conidia_claude_hook_plugin {
    local __conidia_plugin="\${${CLAUDE_HOOK_PLUGIN_DIR_ENV}:-}" __conidia_sep=':'
    __conidia_claude_plugins=
    [ -n "$1" ] && [ "$1" != "\${CONIDIA_CLAUDE_INJECTED_CONFIG_DIR:-}" ] && [ -n "$__conidia_plugin" ] || return 0
    # Why: a Windows path means a Windows Claude, which splits this list on semicolons.
    case "$__conidia_plugin" in [A-Za-z]:*) __conidia_sep=';' ;; esac
    case "$__conidia_sep\${CLAUDE_CODE_PLUGIN_DIRS:-}$__conidia_sep" in *"$__conidia_sep$__conidia_plugin$__conidia_sep"*) return 0 ;; esac
    [ -f "$__conidia_plugin/hooks/hooks.json" ] || return 0
    ! grep -qsE '${CLAUDE_MANAGED_HOOK_COMMAND_PATTERN}' "$1/settings.json" || return 0
    __conidia_claude_plugins="\${CLAUDE_CODE_PLUGIN_DIRS:+$CLAUDE_CODE_PLUGIN_DIRS$__conidia_sep}$__conidia_plugin"
  }
  function claude {
    local __conidia_claude_home __conidia_claude_pointer="\${CONIDIA_CLAUDE_PROFILE_POINTER:-}" __conidia_claude_plugins
    if [[ "\${${CONIDIA_IMAGE_PROTOCOL_ENV}:-}" == '${CONIDIA_IMAGE_PROTOCOL_VALUE}' && -z "\${CLAUDE_CODE_FORCE_TERMINAL_IMAGES+x}" ]]; then
      local -x CLAUDE_CODE_FORCE_TERMINAL_IMAGES=1
    fi
    if [ -z "$__conidia_claude_pointer" ]; then
      __conidia_claude_hook_plugin "\${CLAUDE_CONFIG_DIR:-}"
      if [ -n "$__conidia_claude_plugins" ]; then local -x CLAUDE_CODE_PLUGIN_DIRS="$__conidia_claude_plugins"; fi
      command claude "$@"; return
    fi
    # Why: a WSL pane's pointer is relative to the guest home, which the host cannot know at spawn.
    case "$__conidia_claude_pointer" in '~/'*) __conidia_claude_pointer="\${HOME:-}/\${__conidia_claude_pointer#??}" ;; esac
    __conidia_claude_home="$(cat "$__conidia_claude_pointer" 2>/dev/null || :)"
    if [ -n "\${CLAUDE_CONFIG_DIR:-}" ] && [ "$CLAUDE_CONFIG_DIR" != "\${CONIDIA_CLAUDE_INJECTED_CONFIG_DIR:-}" ] &&
      { [ -z "\${CONIDIA_CLAUDE_USER_CONFIG_DIR:-}" ] || [ "\${CLAUDE_CONFIG_DIR%/}" != "\${CONIDIA_CLAUDE_USER_CONFIG_DIR%/}" ]; }; then
      __conidia_claude_hook_plugin "$CLAUDE_CONFIG_DIR"
      if [ -n "$__conidia_claude_plugins" ]; then local -x CLAUDE_CODE_PLUGIN_DIRS="$__conidia_claude_plugins"; fi
      command claude "$@"; return
    fi
    # Why exec: bash can keep the subshell leading Claude's foreground group; zsh exec runs functions, hence unset -f.
    # Why: Conidia's value replaced the user's own at spawn, so System default restores theirs.
    if [ -z "$__conidia_claude_home" ] && [ -n "\${CLAUDE_CONFIG_DIR:-}" ] && [ -n "\${CONIDIA_CLAUDE_USER_CONFIG_DIR:-}" ]; then
      __conidia_claude_hook_plugin "$CONIDIA_CLAUDE_USER_CONFIG_DIR"
      ( unset CONIDIA_CLAUDE_INJECTED_CONFIG_DIR; export CLAUDE_CONFIG_DIR="$CONIDIA_CLAUDE_USER_CONFIG_DIR"
        [ -z "$__conidia_claude_plugins" ] || export CLAUDE_CODE_PLUGIN_DIRS="$__conidia_claude_plugins"; unset -f claude; exec claude "$@" ); return
    fi
    if [ -z "$__conidia_claude_home" ]; then
      ( unset CLAUDE_CONFIG_DIR CONIDIA_CLAUDE_INJECTED_CONFIG_DIR; unset -f claude; exec claude "$@" ); return
    fi
    case "$__conidia_claude_home" in /*|[A-Za-z]:*) ;; *) return 1 ;; esac
    # Why -m 700: matches the folder Conidia's setup creates; a credentials folder stays private.
    [ -d "$__conidia_claude_home" ] || mkdir -p -m 700 -- "$__conidia_claude_home" 2>/dev/null
    ( export CLAUDE_CONFIG_DIR="$__conidia_claude_home" CONIDIA_CLAUDE_INJECTED_CONFIG_DIR="$__conidia_claude_home"; unset -f claude; exec claude "$@" )
  }
fi
unset __conidia_claude_binary
`
}

/** Leading newline separates the preceding codex fragment, which has no trailing newline. */
export function getFishClaudeShellFunction(): string {
  return `
set -l __conidia_claude_type (type -t claude 2>/dev/null)
if test "$__conidia_claude_type" = file; and begin; test -n "$CONIDIA_CLAUDE_PROFILE_POINTER"; or test -n "$${CLAUDE_HOOK_PLUGIN_DIR_ENV}"; or test "$${CONIDIA_IMAGE_PROTOCOL_ENV}" = '${CONIDIA_IMAGE_PROTOCOL_VALUE}'; end
  # Why: a config folder Conidia never hooked gets Conidia's hooks from its plugin; one already carrying them would post twice.
  function __conidia_claude_hook_plugin
    set -l plugin "$${CLAUDE_HOOK_PLUGIN_DIR_ENV}"
    test -n "$argv[1]"; and test "$argv[1]" != "$CONIDIA_CLAUDE_INJECTED_CONFIG_DIR"; and test -n "$plugin"; or return 0
    set -l sep ':'
    string match -qr '^[A-Za-z]:' -- "$plugin"; and set sep ';'
    contains -- "$plugin" (string split -- $sep "$CLAUDE_CODE_PLUGIN_DIRS"); and return 0
    test -f "$plugin/hooks/hooks.json"; or return 0
    test -f "$argv[1]/settings.json"; and string match -qr -- '${CLAUDE_MANAGED_HOOK_COMMAND_PATTERN}' < "$argv[1]/settings.json"; and return 0
    if test -n "$CLAUDE_CODE_PLUGIN_DIRS"; echo "$CLAUDE_CODE_PLUGIN_DIRS$sep$plugin"; else; echo "$plugin"; end
  end
  function claude
    test "$${CONIDIA_IMAGE_PROTOCOL_ENV}" = '${CONIDIA_IMAGE_PROTOCOL_VALUE}'; and not set -q CLAUDE_CODE_FORCE_TERMINAL_IMAGES; and set -lx CLAUDE_CODE_FORCE_TERMINAL_IMAGES 1
    if test -z "$CONIDIA_CLAUDE_PROFILE_POINTER"
      set -l plugins (__conidia_claude_hook_plugin "$CLAUDE_CONFIG_DIR")
      test -n "$plugins"; and set -lx CLAUDE_CODE_PLUGIN_DIRS "$plugins"
      command claude $argv
      return $status
    end
    # Why: a WSL pane's pointer is relative to the guest home, which the host cannot know at spawn.
    set -l pointer (string replace -r '^~/' "$HOME/" -- "$CONIDIA_CLAUDE_PROFILE_POINTER")
    set -l profile (cat "$pointer" 2>/dev/null)
    set -l own (string trim -r -c / -- "$CONIDIA_CLAUDE_USER_CONFIG_DIR")
    set -l current (string trim -r -c / -- "$CLAUDE_CONFIG_DIR")
    if test -n "$CLAUDE_CONFIG_DIR"; and test "$CLAUDE_CONFIG_DIR" != "$CONIDIA_CLAUDE_INJECTED_CONFIG_DIR"; and begin; test -z "$own"; or test "$current" != "$own"; end
      set -l plugins (__conidia_claude_hook_plugin "$CLAUDE_CONFIG_DIR")
      test -n "$plugins"; and set -lx CLAUDE_CODE_PLUGIN_DIRS "$plugins"
      command claude $argv
      return $status
    end
    # Why command env: a user env function (e.g. grc's) pipes stdout, so Claude would start in --print mode.
    if test -z "$profile"; and test -n "$CLAUDE_CONFIG_DIR"; and test -n "$CONIDIA_CLAUDE_USER_CONFIG_DIR"
      set -l plugins (__conidia_claude_hook_plugin "$CONIDIA_CLAUDE_USER_CONFIG_DIR")
      test -n "$plugins"; and set -lx CLAUDE_CODE_PLUGIN_DIRS "$plugins"
      command env -u CONIDIA_CLAUDE_INJECTED_CONFIG_DIR CLAUDE_CONFIG_DIR="$CONIDIA_CLAUDE_USER_CONFIG_DIR" claude $argv
      return $status
    end
    if test -z "$profile"
      command env -u CLAUDE_CONFIG_DIR -u CONIDIA_CLAUDE_INJECTED_CONFIG_DIR claude $argv
      return $status
    end
    if not string match -qr '^(/|[A-Za-z]:)' -- "$profile"
      return 1
    end
    test -d "$profile"; or mkdir -p -m 700 -- "$profile" 2>/dev/null
    command env CLAUDE_CONFIG_DIR="$profile" CONIDIA_CLAUDE_INJECTED_CONFIG_DIR="$profile" claude $argv
  end
end
set -e __conidia_claude_type
`
}

export function getPowerShellClaudeShellFunction(): string {
  return `$conidiaClaudeCommand = Get-Command claude -ErrorAction SilentlyContinue | Select-Object -First 1
if (($env:CONIDIA_CLAUDE_PROFILE_POINTER -or $env:${CLAUDE_HOOK_PLUGIN_DIR_ENV} -or $env:${CONIDIA_IMAGE_PROTOCOL_ENV} -ceq '${CONIDIA_IMAGE_PROTOCOL_VALUE}') -and $conidiaClaudeCommand -and
    $conidiaClaudeCommand.CommandType -in @("Application", "ExternalScript")) {
function Global:claude {
    $names = @('CLAUDE_CONFIG_DIR', 'CONIDIA_CLAUDE_INJECTED_CONFIG_DIR', 'CLAUDE_CODE_FORCE_TERMINAL_IMAGES', 'CLAUDE_CODE_PLUGIN_DIRS')
    $saved = @{}
    foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
    try {
        if ($env:${CONIDIA_IMAGE_PROTOCOL_ENV} -ceq '${CONIDIA_IMAGE_PROTOCOL_VALUE}' -and -not (Test-Path Env:CLAUDE_CODE_FORCE_TERMINAL_IMAGES)) {
            $env:CLAUDE_CODE_FORCE_TERMINAL_IMAGES = '1'
        }
        $conidiaClaudeHome = ''
        if ($env:CONIDIA_CLAUDE_PROFILE_POINTER -and (Test-Path -LiteralPath $env:CONIDIA_CLAUDE_PROFILE_POINTER -PathType Leaf)) {
            $conidiaClaudeHome = [IO.File]::ReadAllText($env:CONIDIA_CLAUDE_PROFILE_POINTER).TrimEnd()
        }
        # Why the separator swap: Windows names one folder with either separator.
        $own = ("$env:CONIDIA_CLAUDE_USER_CONFIG_DIR" -replace '/', '\\').TrimEnd('\\')
        if (-not $env:CONIDIA_CLAUDE_PROFILE_POINTER -or (
            $env:CLAUDE_CONFIG_DIR -and $env:CLAUDE_CONFIG_DIR -ne $env:CONIDIA_CLAUDE_INJECTED_CONFIG_DIR -and
            (-not $own -or ("$env:CLAUDE_CONFIG_DIR" -replace '/', '\\').TrimEnd('\\') -ne $own))) {
            # A value set in this pane, other than the user's own, wins.
        } elseif (-not $conidiaClaudeHome) {
            Remove-Item Env:CONIDIA_CLAUDE_INJECTED_CONFIG_DIR -ErrorAction SilentlyContinue
            if ($env:CLAUDE_CONFIG_DIR -and $env:CONIDIA_CLAUDE_USER_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR = $env:CONIDIA_CLAUDE_USER_CONFIG_DIR }
            else { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue }
        } elseif (-not [IO.Path]::IsPathRooted($conidiaClaudeHome)) {
            $global:LASTEXITCODE = 1
            return
        } else {
            if (-not [IO.Directory]::Exists($conidiaClaudeHome)) { $null = New-Item -ItemType Directory -Path $conidiaClaudeHome -Force -ErrorAction SilentlyContinue }
            $env:CLAUDE_CONFIG_DIR = $conidiaClaudeHome
            $env:CONIDIA_CLAUDE_INJECTED_CONFIG_DIR = $conidiaClaudeHome
        }
        # Why: a config folder Conidia never hooked gets Conidia's hooks from its plugin; one already carrying them would post twice.
        $conidiaPlugin = $env:${CLAUDE_HOOK_PLUGIN_DIR_ENV}
        $conidiaConfig = $env:CLAUDE_CONFIG_DIR
        $sep = [IO.Path]::PathSeparator
        $plugins = @("$env:CLAUDE_CODE_PLUGIN_DIRS".Split($sep) | Where-Object { $_ })
        if ($conidiaPlugin -and $conidiaConfig -and $conidiaConfig -ne $env:CONIDIA_CLAUDE_INJECTED_CONFIG_DIR -and $plugins -notcontains $conidiaPlugin -and
            (Test-Path -LiteralPath (Join-Path $conidiaPlugin 'hooks/hooks.json') -PathType Leaf) -and
            -not (Select-String -Quiet -Pattern '${CLAUDE_MANAGED_HOOK_COMMAND_PATTERN}' -LiteralPath (Join-Path $conidiaConfig 'settings.json') -ErrorAction SilentlyContinue)) {
            $env:CLAUDE_CODE_PLUGIN_DIRS = (@($plugins) + $conidiaPlugin) -join $sep
        }
        $binary = Get-Command claude -CommandType Application,ExternalScript -ErrorAction Stop | Select-Object -First 1
        $claudeArgs = @(__ConidiaEscapeNativeArgs $binary.Source $args)
        if ($MyInvocation.ExpectingInput) { $input | & $binary.Source @claudeArgs } else { & $binary.Source @claudeArgs }
        $global:LASTEXITCODE = $LASTEXITCODE
    } catch { $global:LASTEXITCODE = 1; Write-Error $_ -ErrorAction Continue }
    finally {
        # Why Remove-Item: on .NET 9+ a $null value (passed as "") creates the variable empty instead of deleting it.
        foreach ($name in $names) {
            if ($null -eq $saved[$name]) { Remove-Item -LiteralPath "Env:$name" -ErrorAction SilentlyContinue }
            else { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
        }
    }
}
}
Remove-Variable conidiaClaudeCommand -ErrorAction SilentlyContinue
`
}
