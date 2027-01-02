// What the syntax cases are written with (see CLAUDE.md).

import fc from 'fast-check'
import { made, type Holes, type Made, type Values } from '../holes.ts'

/** A piece of syntax: its source, and the AST the parser makes of it. */
export type Pair<Out = unknown> = { in: string; out: Out }
export type Case<Out = unknown> = fc.Arbitrary<Pair<Out>>

/** A case: `where` says what goes in its holes, `make` writes the source and the AST with them filled in. */
export const syntax = <Where extends Holes, Out>(where: Where, make: (holes: Values<Where>) => Pair<Out>) => made(where, make)

/** A hole that could have anything, so what uses the case has to say what, with `where`. */
export const unknown: Case = fc.constant(null).map(() => {
  throw new Error('a hole is `unknown`: fill it in with `where`')
})

type HolesOf<C> = C extends Made<infer Where, any> ? keyof Where : never
type Choice<Of extends fc.Arbitrary<unknown>[]> = ReturnType<typeof fc.oneof<Of>> & {
  of: Of
  /** Any one of the same, each with these in the holes that it has: `joined.where({ a: one, b: one, c: one })` */
  where: (others: { [K in HolesOf<Of[number]>]?: Case }) => Case
}

/** Any one of these. They're kept, for the reference. */
export const oneOf = <Of extends fc.Arbitrary<unknown>[]>(...of: Of): Choice<Of> => {
  const it: Choice<Of> = Object.assign(fc.oneof(...of), {
    of,
    where: (others: { [name: string]: Case | undefined }) => {
      const filled = (of as unknown as Made<Holes, Pair>[]).map((c) => c.where(Object.fromEntries(Object.entries(others).filter(([name]) => name in c.holes))))
      return Object.assign(oneOf(...filled), { from: it, given: others })
    },
  })
  return it
}

/** How many of these can be inside each other. */
const DEPTH = 2
let depth = 0

/** What's defined further down, so syntax can have itself inside. `last` is what goes there when it's deep enough. */
export class Later extends fc.Arbitrary<Pair> {
  constructor(readonly of: () => Case, readonly last: Case) {
    super()
  }
  generate(random: fc.Random, bias: number | undefined) {
    const from = depth < DEPTH ? this.of() : this.last
    depth++
    try {
      return this.from(from, from.generate(random, bias))
    } finally {
      depth--
    }
  }
  canShrinkWithoutContext(_: unknown): _ is Pair {
    return false
  }
  shrink(pair: Pair, context: unknown): fc.Stream<fc.Value<Pair>> {
    const { from, its } = context as { from: Case; its: unknown }
    return from.shrink(pair, its).map((value) => this.from(from, value))
  }
  private from(from: Case, { value, context }: fc.Value<Pair>) {
    return new fc.Value(value, { from, its: context })
  }
}
export const later = (of: () => Case, last: Case): Case => new Later(of, last)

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
