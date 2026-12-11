// Clear the launching terminal’s inherited Conidia identity so test branches depend on fixture env, not which agent launched runner.
// Clear the launching terminal's identity too: macOS /etc/zshrc and /etc/bashrc source /etc/{zsh,bash}rc_$TERM_PROGRAM.
for (const name of [
  'CONIDIA_AGENT_SESSION_ID',
  'CONIDIA_STRUCTURED_SESSION',
  'CONIDIA_WORKTREE_ID',
  'CONIDIA_WORKSPACE_ID',
  'CONIDIA_RUNTIME_SOURCE_ID',
  'CONIDIA_RUNTIME_SOURCE_INCARNATION',
  'CONIDIA_RUNTIME_SOURCE_PROFILE_PATH',
  'TERM_PROGRAM',
  'TERM_PROGRAM_VERSION',
  'TERM_SESSION_ID'
]) {
  delete process.env[name]
}
