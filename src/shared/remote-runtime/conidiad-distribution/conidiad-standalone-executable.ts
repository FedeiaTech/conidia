/** Standalone compiled `conidiad` executable names used by zero-Node distribution slots. */
export const CONIDIAD_STANDALONE_POSIX_EXECUTABLE = 'conidiad'
export const CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE = 'conidiad.exe'

export function conidiadStandaloneExecutable(target: string): string {
  return target === 'win32' || target.startsWith('win32-')
    ? CONIDIAD_STANDALONE_WINDOWS_EXECUTABLE
    : CONIDIAD_STANDALONE_POSIX_EXECUTABLE
}
