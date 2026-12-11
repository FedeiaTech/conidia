/** Leads PATH with the managed WSL CLI after startup files ran; an unusable CLI only warns. */
export const WSL_MANAGED_CLI_PATH_RESTORE = `if [ -n "\${CONIDIA_WSL_CLI_DIR:-}" ]; then
  if [ -x "$CONIDIA_WSL_CLI_DIR/\${CONIDIA_CLI_COMMAND:-}" ]; then
    export PATH="$CONIDIA_WSL_CLI_DIR\${PATH:+:$PATH}"
  else
    printf 'Conidia CLI unavailable: cannot run %s. Check WSL Windows-drive mount options.\\n' "$CONIDIA_WSL_CLI_DIR/\${CONIDIA_CLI_COMMAND:-}" >&2
  fi
fi`
