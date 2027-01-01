// Patterns about values: what goes after a colon. test/patterns/ is the reference for what they mean.

import { parseAs, type Bind, type Expr } from '../lang/parser.ts'
import { bool } from './bool.ts'
import { only, or } from './join.ts'
import { nat, natWithin } from './nat.ts'
import type { ValuePattern } from './pattern.ts'
import { rawstring, text } from './text.ts'

export { and, or, only } from './join.ts'
export { natWithin } from './nat.ts'
export { ValuePattern } from './pattern.ts'

export const builtins: ReadonlyMap<string, ValuePattern> = new Map([nat, bool, text, rawstring].map((p) => [p.src, p]))

type Call = Expr & { kind: 'call' }

/** What a pattern's syntax needs from around it. */
export type Around = {
  /** what a name that isn't built in refers to, or `State.open` */
  named(e: Expr): ValuePattern
  /** the value of an expression */
  value(e: Expr): unknown
  /** a value, as a message shows it */
  describe(v: unknown): string
}

/** `-e`, or `l + r` and the like. `number`: the value of an operand. */
export function arithmetic(e: Expr & { kind: 'neg' | 'binary' }, number: (e: Expr) => number): number {
  if (e.kind === 'neg') return -number(e.e)
  const l = number(e.l)
  const r = number(e.r)
  return e.op === '+' ? l + r : e.op === '-' ? l - r : l * r
}

export const usesNames = (e: Expr): boolean => e.kind === 'id' || (e.kind === 'neg' && usesNames(e.e)) || (e.kind === 'binary' && (usesNames(e.l) || usesNames(e.r)))

/** What's given to a built-in pattern, by name: whole numbers, each for one of its `binds`. */
function given({ name, args }: Call, binds: string[], { value, describe }: Around): Record<string, number> {
  const out: Record<string, number> = {}
  for (const arg of args) {
    // as in any call, a name alone is for the bind with that name
    const label = arg.label ?? (arg.value.kind === 'id' ? arg.value.id : null)
    if (label === null) throw new Error(`\`${name}\`: this needs a label, e.g. nat(max: 3)`)
    if (!binds.includes(label)) throw new Error(`\`${name}\` has no \`${label}\`${binds.length ? `: it has ${binds.map((b) => `\`${b}\``).join(' and ')}` : ''}`)
    if (label in out) throw new Error(`\`${name}\`: \`${label}\` is given twice`)
    const n = value(arg.value)
    if (typeof n !== 'number' || !Number.isInteger(n)) throw new Error(`\`${name}\`: \`${label}\` is a whole number, got ${describe(n)}`)
    out[label] = n
  }
  return out
}

/** Whether `e` is a built-in pattern: `nat`, `nat(max: 3)`. */
export const isBuiltin = (e: Expr) => builtins.has(e.kind === 'id' ? e.id : e.kind === 'call' ? e.name : '')

/** The pattern a piece of syntax stands for. Throws an error that says what's wrong with it, if something is. */
export function build(e: Expr, around: Around): ValuePattern {
  if (e.kind === 'or') return or(e.parts.map((part) => build(part, around)))
  if (e.kind === 'num' || e.kind === 'bool') return only(String(e.v), String(e.v))
  if (e.kind === 'str') return only(e.v, JSON.stringify(e.v))
  if (e.kind === 'id' && isBuiltin(e)) return builtins.get(e.id)!
  if (e.kind === 'call' && isBuiltin(e)) {
    if (e.name === 'nat') return natWithin(given(e, ['min', 'max'], around), e.args.some((a) => usesNames(a.value)))
    given(e, [], around)
    return builtins.get(e.name)!
  }
  return around.named(e)
}

/** The pattern written as `src`, for the tests to look at it on its own. `values`: those of the names it uses. */
export function valuePattern(src: string, values: Record<string, unknown> = {}): ValuePattern {
  const value = (e: Expr): unknown => (e.kind === 'num' || e.kind === 'str' ? e.v : e.kind === 'neg' || e.kind === 'binary' ? arithmetic(e, value as (e: Expr) => number) : e.kind === 'id' ? values[e.id] : undefined)
  return build((parseAs('bind', `x: ${src}`) as Bind).pattern, {
    named: () => {
      throw new Error(`only built-in patterns have a name here: ${src}`)
    },
    value,
    describe: (v) => JSON.stringify(v),
  })
}
