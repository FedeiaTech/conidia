// Ignore only plain OS metadata files, or Finder visits mark pristine copies outdated. Preserve mode-bit identity for real scripts.
const OS_METADATA_FILE_NAMES = new Set(['.ds_store', 'thumbs.db', 'ehthumbs.db', 'desktop.ini'])

export function isOsMetadataSkillEntryName(name: string): boolean {
  const folded = name.toLocaleLowerCase('en-US')
  // AppleDouble sidecars appear when the filesystem cannot store macOS metadata inline.
  return OS_METADATA_FILE_NAMES.has(folded) || folded.startsWith('._')
}
