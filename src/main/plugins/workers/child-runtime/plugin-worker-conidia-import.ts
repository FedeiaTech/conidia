// No `node:module` import here: `conidia plugin test` loads this on Node 20.6, which has no registerHooks.

export const isConidiaSpecifier = (specifier: string): boolean =>
  specifier === 'conidia' || specifier.startsWith('conidia/')

/** Why a worker cannot import `conidia` at run time; `conidia plugin test` says the same. */
export function pluginWorkerConidiaImportMessage(specifier: string): string {
  return `cannot import "${specifier}" at run time: it only provides types. Write \`import type { ConidiaWorkerApi } from 'conidia/worker'\` and use the \`conidia\` object passed to activate(conidia).`
}
