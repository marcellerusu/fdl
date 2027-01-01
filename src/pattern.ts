// Patterns: plain data describing a piece of the DOM.
//
//   node = { tags, attrs, texts, children }
//   - tags:     [] means <any>
//   - attrs:    [name, value] constraints, all must hold
//   - texts:    a string must be the whole text of the element, or of something inside it, ignoring the spaces
//               around it and counting several as one. An `$exact` is the same, ignoring nothing;
//               a `$text` (a variable in the spec) is the whole text of the element itself
//   - children: each must match some descendant (not necessarily a direct child)

import type { ValuePattern } from './patterns/index.ts'

/** How a bind's value is kept while a spec runs. Which values it can have is its pattern's to say. */
export type Kind = 'nat' | 'bool' | 'text' | 'enum'

/** `enum`: the one its values are cases of. */
export type Var = { $var: string; kind: Kind; pattern: ValuePattern; enum?: string }
/** `lo..hi`, or `lo..=hi` when it's inclusive. */
export type Range = { $range: { lo: number; hi: number; inclusive: boolean } }
/** `_`: any value of the type, which must be present and valid, and isn't read back. */
export type Any = { $any: Kind; pattern: ValuePattern }
/** The attribute is there, whatever its value. */
export type Present = { $present: true }
export type Value = string | number | Var | Range | Any | Present
/** The element's whole text, as a value. Stricter than a string, so what's read is what's found again. */
export type Text = { $text: Exclude<Value, Range | Present> }
/** A string in braces, `{" a  b"}`: the page's text is exactly this. */
export type Exact = { $exact: string }
export type PNode = { tags: string[]; attrs: [string, Value][]; texts: (string | Exact | Text)[]; children: PNode[]; limits?: Limits[] }
/**
 * Limits that are other binds, `current: nat(max: total)`: checked once an element has been read whole. `node` is the
 * same element, which also reads the binds that weren't given (`own`). They're only for the check: nothing else sees them.
 */
export type Limits = { node: PNode; own: string[]; hold(values: Record<string, unknown>): boolean }
/** `p | q`: the alternatives. An element matches if it matches any of them. Most patterns have one. */
export type Pattern = PNode[]

/** A text that fits a bind's pattern, as the value it's kept as. */
export const valueOf = (text: string, kind: Kind): string | number | boolean => (kind === 'nat' ? Number(text) : kind === 'bool' ? text === 'true' : text)

export const isVar = (v: unknown): v is Var => typeof v === 'object' && v !== null && '$var' in v

/** A variable's text, not text that's written out. */
export const isWhole = (t: PNode['texts'][number]): t is Text => typeof t === 'object' && '$text' in t

export const varsOf = (node: PNode): Var[] => [
  ...node.attrs.map(([, v]) => v).filter(isVar),
  ...node.texts.map((t) => (isWhole(t) ? t.$text : t)).filter(isVar),
  ...node.children.flatMap(varsOf),
]

/** `node`, with any value for each variable in `names`. */
export function withAny(node: PNode, names: string[]): PNode {
  const any = <T>(v: T): T | Any => (isVar(v) && names.includes(v.$var) ? { $any: v.kind, pattern: v.pattern } : v)
  return {
    ...node,
    attrs: node.attrs.map(([k, v]) => [k, any(v)]),
    texts: node.texts.map((t) => (isWhole(t) ? { $text: any(t.$text) } : t)),
    children: node.children.map((child) => withAny(child, names)),
  }
}

/** The names every alternative of `p` reads: only those have a value whichever one an element matched. */
export const readsOf = (p: Pattern): string[] => {
  const [first, ...rest] = p.map((node) => new Set(varsOf(node).map((v) => v.$var)))
  return [...(first ?? [])].filter((name) => rest.every((names) => names.has(name)))
}

// ---- display (for error messages) -------------------------------------------

const fmt = (v: Exclude<Value, Present>): string =>
  typeof v === 'string' ? JSON.stringify(v)
  : typeof v === 'number' ? `{${v}}`
  : isVar(v) ? `{${v.$var}}`
  : '$any' in v ? '{_}'
  : `{${v.$range.lo}${v.$range.inclusive ? '..=' : '..'}${v.$range.hi}}`

export const display = (p: Pattern): string => p.map(shape).join(' | ') || 'nothing'

function shapeOfText(t: PNode['texts'][number]): string {
  if (typeof t === 'string') return t
  const v = isWhole(t) ? t.$text : t.$exact
  return typeof v === 'string' ? `{${fmt(v)}}` : fmt(v)
}

function shape(node: PNode): string {
  const tag = node.tags.length ? node.tags.join('&') : 'any'
  const attrs = node.attrs.map(([k, v]) => (typeof v === 'object' && '$present' in v ? ` ${k}` : ` ${k}=${fmt(v)}`)).join('')
  const inside = [...node.texts.map(shapeOfText), ...node.children.map(shape)]
  return inside.length ? `<${tag}${attrs}>${inside.join('')}</${tag}>` : `<${tag}${attrs} />`
}
