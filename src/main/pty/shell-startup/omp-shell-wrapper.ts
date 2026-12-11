// Typed OMP needs Conidia's status extension explicitly; preserve PI_CODING_AGENT_DIR as the user's mutable auth/config/session home.

const OMP_SUBCOMMANDS = [
  '__complete',
  'acp',
  'agents',
  'auth-broker',
  'auth-gateway',
  'bench',
  'commit',
  'completions',
  'config',
  'dry-balance',
  'gallery',
  'grep',
  'grievances',
  'install',
  'join',
  'models',
  'plugin',
  'read',
  'say',
  'search',
  'setup',
  'shell',
  'ssh',
  'stats',
  'tiny-models',
  'token',
  'ttsr',
  'update',
  'usage',
  'worktree',
  'q',
  'wt'
] as const

export function getPosixOmpShellWrapper(): string {
  const subcommands = OMP_SUBCOMMANDS.map((value) => `'${value}'`).join('|')
  return `# Why: OMP does not auto-load Conidia's managed status extension; wrap only
# interactive launch invocations so subcommands such as \`omp config\` keep
# their normal argv shape.
__conidia_omp_should_skip_extension() {
  case "\${1:-}" in
    'help'|'--help'|'-h'|'--version'|'-v') return 0 ;;
    ${subcommands}) return 0 ;;
  esac
  return 1
}
__conidia_omp_cwd_is_usable() {
  local __conidia_physical_cwd
  [[ -x . ]] || return 1
  if [[ -n "\${PWD:-}" && -d "\${PWD:-}" ]]; then
    [[ "\${PWD}" -ef . ]]
  else
    # Why compare the path: shell builtins can print a cached path for a deleted cwd.
    __conidia_physical_cwd="$(builtin pwd -P 2>/dev/null)" || return 1
    [[ -d "$__conidia_physical_cwd" && "$__conidia_physical_cwd" -ef . ]]
  fi
}
__conidia_omp_invoke() {
  local __conidia_use_extension="$1"
  shift
  if [[ $__conidia_use_extension -eq 1 && -n "\${CONIDIA_OMP_STATUS_EXTENSION:-}" && -f "\${CONIDIA_OMP_STATUS_EXTENSION}" ]]; then
    if [[ "\${1:-}" == "launch" ]]; then
      shift
      command omp launch --extension "\${CONIDIA_OMP_STATUS_EXTENSION}" "$@"
    else
      command omp --extension "\${CONIDIA_OMP_STATUS_EXTENSION}" "$@"
    fi
  else
    command omp "$@"
  fi
}
__conidia_omp() {
  local __conidia_use_extension=1
  __conidia_omp_should_skip_extension "\${1:-}" && __conidia_use_extension=0
  if ! __conidia_omp_cwd_is_usable; then
    local __conidia_logical_cwd="\${PWD:-\${CONIDIA_WORKTREE_PATH:-\${CONIDIA_ROOT_PATH:-}}}"
    # Why: a restored shell can retain the deleted directory inode after its path is recreated.
    (
      if [[ -z "$__conidia_logical_cwd" ]]; then
        printf 'Conidia: OMP cannot start because no terminal working directory is available. Open a new terminal in an existing directory.\\n' >&2
        return 1
      fi
      if ! builtin cd -P -- "$__conidia_logical_cwd" 2>/dev/null; then
        printf 'Conidia: OMP cannot access the terminal working directory "%s". Open a new terminal in an existing directory.\\n' "$__conidia_logical_cwd" >&2
        return 1
      fi
      __conidia_omp_invoke "$__conidia_use_extension" "$@"
    )
  else
    __conidia_omp_invoke "$__conidia_use_extension" "$@"
  fi
}
if [[ -n "\${CONIDIA_OMP_STATUS_EXTENSION:-}" ]]; then
  # Why the function reserved word: it suppresses alias expansion of the name, which
  # an \`alias omp\` otherwise rewrites at parse time, aborting the rest of the file.
  function omp { __conidia_omp "$@"; }
fi
`
}

export function getPowerShellOmpShellWrapper(): string {
  const subcommands = OMP_SUBCOMMANDS.map((value) => `'${value}'`).join(', ')
  return `# Why: OMP does not auto-load Conidia's managed status extension; wrap only
# interactive launch invocations so subcommands such as \`omp config\` keep
# their normal argv shape.
function Global:__ConidiaOmpShouldSkipExtension {
    param([string]$Name)
    $skip = @("help", "--help", "-h", "--version", "-v") + @(${subcommands})
    return $skip -contains $Name
}
if ($env:CONIDIA_OMP_STATUS_EXTENSION) {
    function Global:omp {
        $conidiaUseExtension = -not (__ConidiaOmpShouldSkipExtension -Name ([string]($args[0])))
        $conidiaStatus = 0
        $conidiaCommand = Get-Command omp -CommandType Application,ExternalScript -ErrorAction SilentlyContinue | Select-Object -First 1
        if (-not $conidiaCommand) {
            Write-Error "omp executable not found"
            $conidiaStatus = 127
        } elseif ($conidiaUseExtension -and $env:CONIDIA_OMP_STATUS_EXTENSION -and
            (Test-Path -LiteralPath $env:CONIDIA_OMP_STATUS_EXTENSION)) {
            if ($args.Count -gt 0 -and $args[0] -eq "launch") {
                $conidiaLaunchArgs = @($args | Select-Object -Skip 1)
                & $conidiaCommand.Source launch --extension $env:CONIDIA_OMP_STATUS_EXTENSION @conidiaLaunchArgs
            } else {
                & $conidiaCommand.Source --extension $env:CONIDIA_OMP_STATUS_EXTENSION @args
            }
            $conidiaStatus = $LASTEXITCODE
        } else {
            & $conidiaCommand.Source @args
            $conidiaStatus = $LASTEXITCODE
        }

        $global:LASTEXITCODE = $conidiaStatus
    }
}
`
}
