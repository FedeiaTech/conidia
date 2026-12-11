/** Shift traditionally forces system browser; the inversion setting instead chooses the other destination when system is already default. */
export function resolveModifierRouting(
  modifierHeld: boolean,
  openLinksInApp: boolean,
  modifierInverts: boolean
): { wantsConidia: boolean; wantsSystemBrowser: boolean } {
  if (!modifierHeld) {
    return { wantsConidia: false, wantsSystemBrowser: false }
  }
  if (!modifierInverts) {
    return { wantsConidia: false, wantsSystemBrowser: true }
  }
  return { wantsConidia: !openLinksInApp, wantsSystemBrowser: openLinksInApp }
}
