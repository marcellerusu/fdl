// Patterns: plain data describing a piece of the DOM.
//
//   node = { tags, attrs, texts, children }
//   - tags:     [] means <any>
//   - attrs:    [name, value] constraints, all must hold
//   - texts:    a string must be the whole text of the element, or of something inside it, ignoring the spaces
//               around it and counting several as one. An `$exact` is the same, ignoring nothing;
//               a `$text` (a variable in the spec) is the whole text of the element itself
//   - children: each must match some descendant (not necessarily a direct child)

import type { Fact } from './lang/open.ts'
import { numberIn, type ValuePattern } from './patterns/index.ts'
import type { Calc } from './patterns/rules.ts'

/** What a bind's values are, to choose how one is shown and entered. Which values it can have is its pattern's to say. */
export type Kind = 'nat' | 'bool' | 'text' | 'enum'

/**
 * `enum`: the one its values are cases of. `open`: it's a bind that a call left out, so it has some value, and nobody asks
 * which. `calc`: what its value is calculated from, if it is.
 */
export type Var = { $var: string; kind: Kind; pattern: ValuePattern; enum?: string; open?: true; calc?: Calc }
/** `lo..hi`, or `lo..=hi` when it's inclusive. */
export type Range = { $range: { lo: number; hi: number; inclusive: boolean } }
/** What a call leaves out, or a pattern like `nat`: any value that fits, which must be present and valid, and isn't read back. */
export type Any = { $any: Kind; pattern: ValuePattern }
/** The attribute is there, whatever its value. */
export type Present = { $present: true }
export type Value = string | Var | Range | Any | Present
/** The element's whole text, as a value. Stricter than a string, so what's read is what's found again. */
export type Text = { $text: Exclude<Value, Range | Present> }
/** A string in braces, `{" a  b"}`: the page's text is exactly this. */
export type Exact = { $exact: string }
export type PNode = { tags: string[]; attrs: [string, Value][]; texts: (string | Exact | Text)[]; children: PNode[]; limits?: Limits[] }
/**
 * What's checked once an element has been read whole: limits that are other binds, `current: nat(max: total)`, and that each
 * bind a call left out has one value. `node` is the same element, which also reads those binds (`own`). They're only for the
 * check: nothing else sees them. `settle`: the values, with those that `facts` say, or undefined if they can't all be true.
 * `again`: patterns inside have limits too, which need those values.
 */
export type Limits = { node: PNode; own: string[]; facts: Fact[]; settle(values: Record<string, unknown>): Record<string, unknown> | undefined; again: boolean }
/** `p | q`: the alternatives. An element matches if it matches any of them. Most patterns have one. */
export type Pattern = PNode[]

export const isVar = (v: unknown): v is Var => typeof v === 'object' && v !== null && '$var' in v

/** A variable's text, not text that's written out. */
export const isWhole = (t: PNode['texts'][number]): t is Text => typeof t === 'object' && '$text' in t

export const varsOf = (node: PNode): Var[] => [
  ...node.attrs.map(([, v]) => v).filter(isVar),
  ...node.texts.map((t) => (isWhole(t) ? t.$text : t)).filter(isVar),
  ...node.children.flatMap(varsOf),
]

/** Every check inside `node`, also in its children. */
export const limitsOf = (node: PNode): Limits[] => [...new Set([...(node.limits ?? []).flatMap((l) => [l, ...limitsOf(l.node)]), ...node.children.flatMap(limitsOf)])]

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
  typeof v === 'string' ? (numberIn(v) === undefined ? JSON.stringify(v) : `{${v}}`)
  : isVar(v) ? `{${v.$var}}`
  : '$any' in v ? `{${v.pattern.src}}`
  : `{${v.$range.lo}${v.$range.inclusive ? '..=' : '..'}${v.$range.hi}}`

export const display = (p: Pattern): string => p.map(shape).join(' | ') || 'nothing'

function shapeOfText(t: PNode['texts'][number]): string {
  if (typeof t === 'string') return t
  const v = isWhole(t) ? t.$text : t.$exact
  return typeof v === 'string' ? `{${JSON.stringify(v)}}` : fmt(v)
}

function shape(node: PNode): string {
  const tag = node.tags.length ? node.tags.join('&') : 'any'
  const attrs = node.attrs.map(([k, v]) => (typeof v === 'object' && '$present' in v ? ` ${k}` : ` ${k}=${fmt(v)}`)).join('')
  const inside = [...node.texts.map(shapeOfText), ...node.children.map(shape)]
  return inside.length ? `<${tag}${attrs}>${inside.join('')}</${tag}>` : `<${tag}${attrs} />`
}
