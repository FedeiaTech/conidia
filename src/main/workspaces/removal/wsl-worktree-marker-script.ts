import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { RemoveLocalWorktreeMarkerOptions } from './local-worktree-filesystem'

const PARSE_CONIDIA_GITDIR_LINE = [
  'conidia_line=$(LC_ALL=C head -n 1 ./.git)',
  'conidia_line="${conidia_line%"${conidia_line##*[![:space:]]}"}"',
  'case "$conidia_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) conidia_gitdir=${conidia_line#*:}; conidia_gitdir="${conidia_gitdir#"${conidia_gitdir%%[![:space:]]*}"}" ;; *) conidia_gitdir="" ;; esac'
].join(' && ')

const VERIFY_MARKER_BATCH_AND_RM = quotePosixShell(
  [
    'conidia_t=$1; conidia_rm=$2; conidia_mid=$3; conidia_sgd=$4; shift 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$conidia_t" 2>/dev/null)" = "$conidia_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$conidia_rm" ] || exit 4;',
    "if conidia_m=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$conidia_m\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac;",
    '[ "${conidia_m#*#}" = "$conidia_mid" ] || exit 4;',
    'conidia_line=$(LC_ALL=C head -n 1 ./.git) || exit 4;',
    'conidia_line="${conidia_line%"${conidia_line##*[![:space:]]}"}";',
    'case "$conidia_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) conidia_gd=${conidia_line#*:}; conidia_gd="${conidia_gd#"${conidia_gd%%[![:space:]]*}"}" ;; *) conidia_gd="" ;; esac;',
    '[ "$conidia_gd" = "$conidia_sgd" ] || exit 4;',
    'LC_ALL=C exec rm -rf -- "$@";',
    "else case \"$conidia_m\" in *': No such file or directory'|*': Not a directory') exit 0 ;; *) printf '%s\\n' \"$conidia_m\" >&2; exit 1 ;; esac; fi"
  ].join(' ')
)

const VERIFY_MARKERLESS_BATCH_AND_RM = quotePosixShell(
  [
    'conidia_t=$1; conidia_rm=$2; shift 2;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$conidia_t" 2>/dev/null)" = "$conidia_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$conidia_rm" ] || exit 4;',
    "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;",
    'LC_ALL=C exec rm -rf -- "$@"'
  ].join(' ')
)

// Pin the sweep to a subshell cwd verified against conidia_root_meta, re-verify before each rm batch, and exit the subshell before rmdir.
export function buildWslMarkerLastScript(
  target: string,
  {
    expectedMarker,
    forbidAnyMarker = false,
    expectedRoot,
    requireMarker = false
  }: RemoveLocalWorktreeMarkerOptions
): string {
  const expectedClause = forbidAnyMarker
    ? ' || true'
    : expectedMarker !== undefined
      ? ` || [ "$conidia_gitdir#$conidia_marker_ino" != ${quotePosixShell(expectedMarker)} ]`
      : ''
  const expectedRootClause =
    expectedRoot !== undefined
      ? `if [ "\${conidia_root_meta#*#}" != ${quotePosixShell(expectedRoot)} ]; then exit 4; fi;`
      : ''
  const markerlessBranch = requireMarker
    ? "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;"
    : [
        "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi &&",
        `conidia_find_status=0; LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKERLESS_BATCH_AND_RM} sh "$conidia_target" "$conidia_root_meta" {} + || conidia_find_status=$?;`,
        'conidia_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$conidia_target") || exit $? &&',
        'case "$conidia_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
        'if [ "$conidia_cur_root" != "$conidia_root_meta" ]; then exit 4; fi &&',
        "if conidia_after=$(LC_ALL=C stat -c '%F' -- ./.git 2>&1); then exit 4;",
        'else case "$conidia_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$conidia_find_status" -ne 0 ]; then exit "$conidia_find_status"; fi ;; *) printf \'%s\\n\' "$conidia_after" >&2; exit 1 ;; esac; fi;'
      ].join(' ')
  return [
    `conidia_target=${target};`,
    'conidia_root_meta=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$conidia_target") || exit $?;',
    'case "$conidia_root_meta" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    expectedRootClause,
    '( cd -P -- "$conidia_target" || exit $?;',
    "conidia_pwd_meta=$(LC_ALL=C stat -c '%F#%d:%i' -- .) || exit $?;",
    'if [ "$conidia_pwd_meta" != "$conidia_root_meta" ]; then exit 4; fi;',
    "if conidia_meta=$(LC_ALL=C stat -c '%F#%d:%i#%i' -- ./.git 2>&1); then conidia_has_git=1;",
    "else case \"$conidia_meta\" in *': No such file or directory'|*': Not a directory') conidia_has_git=0 ;; *) printf '%s\\n' \"$conidia_meta\" >&2; exit 1 ;; esac; fi;",
    'if [ "$conidia_has_git" = 1 ]; then',
    "case \"$conidia_meta\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'conidia_rest=${conidia_meta#*#} && conidia_marker_id=${conidia_rest%#*} && conidia_marker_ino=${conidia_rest#*#} &&',
    `${PARSE_CONIDIA_GITDIR_LINE} &&`,
    `if [ -z "$conidia_gitdir" ]${expectedClause}; then exit 4; fi &&`,
    'conidia_saved_gitdir=$conidia_gitdir &&',
    `conidia_find_status=0; if [ -n "$(LC_ALL=C find -P . -mindepth 1 -maxdepth 1 -name .git -print)" ]; then LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$conidia_target" "$conidia_root_meta" "$conidia_marker_id" "$conidia_saved_gitdir" {} + || conidia_find_status=$?; else LC_ALL=C find -P . -mindepth 1 -maxdepth 1 \\( ! -iname .git -o ! -samefile ./.git \\) -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$conidia_target" "$conidia_root_meta" "$conidia_marker_id" "$conidia_saved_gitdir" {} + || conidia_find_status=$?; fi;`,
    'conidia_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$conidia_target") || exit $? &&',
    'case "$conidia_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
    'if [ "$conidia_cur_root" != "$conidia_root_meta" ]; then exit 4; fi &&',
    "if conidia_after=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$conidia_after\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'if [ "${conidia_after#*#}" != "$conidia_marker_id" ]; then exit 4; fi &&',
    `${PARSE_CONIDIA_GITDIR_LINE} &&`,
    'if [ "$conidia_gitdir" != "$conidia_saved_gitdir" ]; then exit 4; fi &&',
    'if [ "$conidia_find_status" -ne 0 ]; then exit "$conidia_find_status"; fi &&',
    'LC_ALL=C rm -f -- ./.git;',
    'else case "$conidia_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$conidia_find_status" -ne 0 ]; then exit "$conidia_find_status"; fi ;; *) printf \'%s\\n\' "$conidia_after" >&2; exit 1 ;; esac; fi;',
    'else',
    markerlessBranch,
    'fi ) || exit $?;',
    'conidia_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$conidia_target") || exit $?;',
    'case "$conidia_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    'if [ "$conidia_cur_root" != "$conidia_root_meta" ]; then exit 4; fi;',
    'if ! LC_ALL=C rmdir -- "$conidia_target"; then',
    'if LC_ALL=C stat -c \'%F\' -- "$conidia_target/.git" >/dev/null 2>&1; then exit 4; fi;',
    `if [ -n "$(LC_ALL=C ls -A -- "$conidia_target" 2>/dev/null)" ]; then exit ${requireMarker ? '4' : '5'}; fi;`,
    'exit 1;',
    'fi'
  ]
    .filter(Boolean)
    .join(' ')
}
