// Login profiles can rebuild PATH; re-add Conidia's CLI first and Conidia's own agent copies last.
export const CONIDIA_CLI_POSIX_PATH_RESTORE = `if [ -n "\${CONIDIA_CLI_BIN_DIR:-}" ]; then
  case "\${PATH:-}" in
    "$CONIDIA_CLI_BIN_DIR"|"$CONIDIA_CLI_BIN_DIR":*) ;;
    *) export PATH="$CONIDIA_CLI_BIN_DIR\${PATH:+:$PATH}" ;;
  esac
fi
if [ -n "\${CONIDIA_MANAGED_AGENT_PATH:-}" ]; then
  case ":\${PATH:-}:" in
    *":$CONIDIA_MANAGED_AGENT_PATH:"*) ;;
    *) export PATH="\${PATH:+$PATH:}$CONIDIA_MANAGED_AGENT_PATH" ;;
  esac
fi`
