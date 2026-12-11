export function browserFileUrlToAbsolutePath(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'file:') {
      return null
    }
    const hostPrefix =
      parsed.hostname && parsed.hostname !== 'localhost' ? `//${parsed.hostname}` : ''
    const absolutePath = `${hostPrefix}${decodeURIComponent(parsed.pathname)}`
    const isDrivePath = /^\/[A-Za-z]:\//.test(absolutePath)
    const filePath = isDrivePath ? absolutePath.slice(1) : absolutePath
    // Windows drive and UNC paths spell with backslashes.
    return isDrivePath || filePath.startsWith('//') ? filePath.replaceAll('/', '\\') : filePath
  } catch {
    return null
  }
}

export function getBrowserLocalHtmlFile(url: string): { filePath: string } | null {
  const filePath = browserFileUrlToAbsolutePath(url)
  return filePath && /\.html?$/i.test(filePath) ? { filePath } : null
}
