// What the syntax cases are written with (see CLAUDE.md).

import fc from 'fast-check'

/** A piece of syntax: its source, and the AST the parser makes of it. */
export type Pair<Out = unknown> = { in: string; out: Out }
export type Case<Out = unknown> = fc.Arbitrary<Pair<Out>>

type Values<Where> = { [K in keyof Where]: Where[K] extends fc.Arbitrary<infer T> ? T : never }

/** A case: `where` says what goes in its holes, `make` writes the source and the AST with them filled in. */
export const syntax = <Where extends Record<string, fc.Arbitrary<unknown>>, Out>(where: Where, make: (holes: Values<Where>) => Pair<Out>): Case<Out> =>
  fc.record<Record<string, unknown>>(where).map((holes) => make(holes as Values<Where>))

type Hole = string | Pair | Hole[]
const source = (hole: Hole): string => (Array.isArray(hole) ? hole.map(source).join(', ') : typeof hole === 'string' ? hole : hole.in)

/** Source with holes: a string goes in as it is, a pair as its source, a list with commas between. */
export const p = (text: TemplateStringsArray, ...holes: Hole[]) => String.raw({ raw: text }, ...holes.map(source))

/** The words of the language, which nothing in a spec can be named after. */
export const RESERVED = [
  ...['pattern', 'behaviour', 'invariant', 'is', 'where'],
  ...['click', 'right', 'hover', 'drag', 'type', 'keypress', 'assert', 'for', 'match', 'else', 'within'],
  ...['and', 'in', 'all', 'some', 'none', 'len'],
  ...['true', 'false', 'nat', 'bool', 'text', 'rawstring', '_'],
]

/** A name a spec can make up. */
export const word = fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,7}$/).filter((name) => !RESERVED.includes(name))
