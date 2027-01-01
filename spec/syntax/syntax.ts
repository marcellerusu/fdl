// What the syntax cases are written with (see CLAUDE.md).

import fc from 'fast-check'
import { made, type Holes, type Values } from '../holes.ts'

/** A piece of syntax: its source, and the AST the parser makes of it. */
export type Pair<Out = unknown> = { in: string; out: Out }
export type Case<Out = unknown> = fc.Arbitrary<Pair<Out>>

/** A case: `where` says what goes in its holes, `make` writes the source and the AST with them filled in. */
export const syntax = <Where extends Holes, Out>(where: Where, make: (holes: Values<Where>) => Pair<Out>) => made(where, make)

/** Any one of these. They're kept, for the reference. */
export const oneOf = <Of extends fc.Arbitrary<unknown>[]>(...of: Of) => Object.assign(fc.oneof(...of), { of })

type Hole = string | Pair | Hole[]
const source = (hole: Hole): string => (Array.isArray(hole) ? hole.map(source).join(', ') : typeof hole === 'string' ? hole : hole.in)

/** Source with holes: a string goes in as it is, a pair as its source, a list with commas between. */
export const p = (text: TemplateStringsArray, ...holes: Hole[]) => String.raw({ raw: text }, ...holes.map(source))

// ---- names ------------------------------------------------------------------

/** The words of the language, which nothing in a spec can be named after. */
export const RESERVED = [
  ...['pattern', 'behaviour', 'invariant', 'is', 'where'],
  ...['click', 'right', 'hover', 'drag', 'type', 'keypress', 'assert', 'for', 'match', 'else', 'within'],
  ...['and', 'in', 'all', 'some', 'none', 'len'],
  ...['true', 'false', 'nat', 'bool', 'text', 'rawstring'],
]

const isName = (name: string) => !RESERVED.includes(name)

/** A name a spec can make up. The tests try odd ones, and the reference shows `examples`. */
export const word = Object.assign(fc.stringMatching(/^[A-Za-z_][A-Za-z0-9_]{0,7}$/).filter(isName), { examples: fc.lorem({ maxCount: 1 }).filter(isName) })
