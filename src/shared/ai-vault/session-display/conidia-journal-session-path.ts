const CONIDIA_JOURNAL_SESSION_MARKER = '#conidia-journal:'

export function buildConidiaJournalSessionPath(dbPath: string, conidiaSessionId: string): string {
  return `${dbPath}${CONIDIA_JOURNAL_SESSION_MARKER}${conidiaSessionId}`
}

export function splitConidiaJournalSessionPath(
  filePath: string
): { dbPath: string; conidiaSessionId: string } | null {
  const index = filePath.lastIndexOf(CONIDIA_JOURNAL_SESSION_MARKER)
  if (index <= 0) {
    return null
  }
  const dbPath = filePath.slice(0, index)
  const conidiaSessionId = filePath.slice(index + CONIDIA_JOURNAL_SESSION_MARKER.length)
  if (
    !conidiaSessionId ||
    conidiaSessionId.includes('/') ||
    conidiaSessionId.includes('\\') ||
    conidiaSessionId.includes('#')
  ) {
    return null
  }
  return { dbPath, conidiaSessionId }
}

export function isConidiaJournalSessionPath(filePath: string): boolean {
  return splitConidiaJournalSessionPath(filePath) !== null
}
