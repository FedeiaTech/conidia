// The Conidia profile this conidiad opened at startup, which it serves for the process's life.

let served: string | null = null

export function recordConidiadServedProfile(profileId: string): void {
  served = profileId
}

/** Null before a profile opens: nothing is served yet. */
export function conidiadServedProfileId(): string | null {
  return served
}
