import type { Expr } from '../lang/parser.ts'
import { ValuePattern } from './pattern.ts'

/**
 * The patterns about values that a spec defines, by name. Each is made the first time it's asked for, so they can be defined
 * in any order. `make`: the pattern that a definition's body stands for.
 */
export function definitions(bodies: ReadonlyMap<string, Expr>, make: (body: Expr) => ValuePattern): (name: string) => ValuePattern {
  const made = new Map<string, ValuePattern>()
  const making: string[] = []
  return (name) => {
    const found = made.get(name)
    if (found) return found
    const at = making.indexOf(name)
    if (at >= 0) {
      const through = making.slice(at + 1).map((n) => `\`${n}\``)
      throw new Error(`\`${name}\` is defined as itself${through.length ? `, through ${through.join(' and ')}` : ''}`)
    }
    making.push(name)
    try {
      const pattern = new ValuePattern(name, make(bodies.get(name)!).parts)
      made.set(name, pattern)
      return pattern
    } finally {
      making.pop()
    }
  }
}

// uses of those names, `Digit` or `Digit()`. They look like variables, but say what fits as `nat` does
const uses = new WeakSet<Expr>()
export const isNamed = (e: Expr): boolean => uses.has(e)

/** The name that `e` uses, if it's one of those. */
export const namedBy = (e: Expr): string | undefined => (!uses.has(e) ? undefined : e.kind === 'id' ? e.id : (e as Expr & { kind: 'call' }).name)

/** Notes every use of `names` in `ast`, so it's taken for a pattern and not for a variable. */
export function noteUses(ast: unknown, names: { has(name: string): boolean }) {
  if (Array.isArray(ast)) ast.forEach((x) => noteUses(x, names))
  else if (typeof ast === 'object' && ast !== null) {
    const e = ast as Expr
    if ((e.kind === 'id' && names.has(e.id)) || (e.kind === 'call' && !e.args.length && names.has(e.name))) uses.add(e)
    Object.values(ast).forEach((x) => noteUses(x, names))
  }
}
