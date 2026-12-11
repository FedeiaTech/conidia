let openBrowser: ((url: string) => Promise<void>) | null = null

/** Installed by the desktop app; a host without it (a server) signs in nowhere. */
export function setAgentToolSignInBrowser(open: ((url: string) => Promise<void>) | null): void {
  openBrowser = open
}

export function getAgentToolSignInBrowser(): ((url: string) => Promise<void>) | null {
  return openBrowser
}
