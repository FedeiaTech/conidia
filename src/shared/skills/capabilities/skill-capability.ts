/** Gate the new method so old hosts show a disabled action rather than a method-not-found failure. */
export const SKILL_DELETE_CAPABILITY = 'skills.delete.v1' as const

export const SKILL_DELETE_UPDATE_REQUIRED_MESSAGE =
  'Update Conidia on the selected machine to delete skills.'

/** skills.planBundledConidia/executeBundledConidia v1 freezes op/reason enums; unknown values render “Needs attention”. */
export const BUNDLED_CONIDIA_SKILL_CAPABILITY = 'skills.bundled-conidia.v1' as const
/** The host recognizes canonical names and can migrate former placements. */
export const BUNDLED_CONIDIA_SKILL_RENAMES_CAPABILITY = 'skills.bundled-conidia-renames.v1' as const

/** Gates skills.autoUpdateBundledConidia; older hosts fall back to asking before every update. */
export const BUNDLED_CONIDIA_SKILL_AUTO_UPDATE_CAPABILITY =
  'skills.bundled-conidia-auto-update.v1' as const

export const BUNDLED_CONIDIA_SKILL_UPDATE_REQUIRED_MESSAGE =
  'Update Conidia on the server to update its Conidia skills.'

/** skills.discover scans a workspace named only by worktreeId, so phones without its folder can ask. */
export const SKILL_DISCOVER_WORKSPACE_CAPABILITY = 'skills.discover-workspace.v1' as const

export const SKILL_RUNTIME_CAPABILITIES = [
  SKILL_DELETE_CAPABILITY,
  BUNDLED_CONIDIA_SKILL_CAPABILITY,
  BUNDLED_CONIDIA_SKILL_RENAMES_CAPABILITY,
  BUNDLED_CONIDIA_SKILL_AUTO_UPDATE_CAPABILITY,
  SKILL_DISCOVER_WORKSPACE_CAPABILITY
] as const
