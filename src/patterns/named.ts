import type { Expr } from '../lang/parser.ts'

// Uses of the patterns about values that a spec defines, `Digit` or `AtMost(n: 3)`. They look like variables and calls, but say what
// fits as `nat` does.
const uses = new WeakSet<Expr>()
export const isNamed = (e: Expr): boolean => uses.has(e)

/** The name that `e` uses, if it's one of those. */
export const namedBy = (e: Expr): string | undefined => (!uses.has(e) ? undefined : e.kind === 'id' ? e.id : (e as Expr & { kind: 'call' }).name)

/** `copy`, which uses the same name as `e`. */
export const sameUse = (e: Expr, copy: Expr): Expr => (uses.has(e) && uses.add(copy), copy)

/** Notes every use of `names` in `ast`, so it's taken for a pattern and not for a variable. */
export function noteUses(ast: unknown, names: { has(name: string): boolean }) {
  if (Array.isArray(ast)) ast.forEach((x) => noteUses(x, names))
  else if (typeof ast === 'object' && ast !== null) {
    const e = ast as Expr
    if ((e.kind === 'id' && names.has(e.id)) || (e.kind === 'call' && names.has(e.name))) uses.add(e)
    Object.values(ast).forEach((x) => noteUses(x, names))
  }
}
