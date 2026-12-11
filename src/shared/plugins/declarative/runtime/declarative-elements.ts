/** JSX element factory for the guest `conidia` module. Elements are plain data until rendered. */

export const CONIDIA_ELEMENT = Symbol.for('conidia.declarative.element')
export const Fragment = Symbol.for('conidia.declarative.fragment')

export type ConidiaProps = Record<string, unknown>
/** Loosely typed on purpose: author-facing prop types live in the published `conidia` typings. */
export type ConidiaComponent = (props: ConidiaProps) => unknown
export type ConidiaElementType = string | typeof Fragment | ConidiaComponent

export type ConidiaElement = {
  readonly $$typeof: typeof CONIDIA_ELEMENT
  readonly type: ConidiaElementType
  readonly props: ConidiaProps
  readonly key: string | undefined
}

export function isConidiaElement(value: unknown): value is ConidiaElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    '$$typeof' in value &&
    value.$$typeof === CONIDIA_ELEMENT
  )
}

function createElement(type: ConidiaElementType, props: ConidiaProps, key: unknown): ConidiaElement {
  return Object.freeze({
    $$typeof: CONIDIA_ELEMENT,
    type,
    props,
    key: key === undefined || key === null ? undefined : String(key)
  })
}

/** Automatic runtime (`jsx`/`jsxs`/`jsxDEV`): children arrive inside `props`. */
export function jsx(type: ConidiaElementType, props: ConidiaProps | null, key?: unknown): ConidiaElement {
  const { key: propKey, ...rest } = props ?? {}
  return createElement(type, rest, key ?? propKey)
}

/** Classic runtime (`h`, `jsxFactory`): children arrive as trailing arguments. */
export function h(
  type: ConidiaElementType,
  props: ConidiaProps | null,
  ...children: unknown[]
): ConidiaElement {
  const { key, ...rest } = props ?? {}
  if (children.length > 0) {
    rest.children = children.length === 1 ? children[0] : children
  }
  return createElement(type, rest, key)
}
