// Patterns about values: what goes after a colon. test/patterns/ is the reference for what they mean.

import { parseAs, type Bind, type Expr } from '../lang/parser.ts'
import { bool } from './bool.ts'
import { only, or } from './join.ts'
import { nat, natWithin, numberIn, spanOf, type Span } from './nat.ts'
import type { ValuePattern } from './pattern.ts'
import { rawstring, text, withLength } from './text.ts'

export { and, or, only } from './join.ts'
export { natWithin, numberIn } from './nat.ts'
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

/** The names of variables in `e`, also in what a built-in pattern is given: those that it's computed from. */
export function namesUsed(e: Expr): string[] {
  if (e.kind === 'id') return builtins.has(e.id) ? [] : [e.id]
  if (e.kind === 'neg') return namesUsed(e.e)
  if (e.kind === 'binary') return [...namesUsed(e.l), ...namesUsed(e.r)]
  if (e.kind === 'or') return e.parts.flatMap(namesUsed)
  if (e.kind === 'call') return e.args.flatMap((a) => namesUsed(a.value))
  return []
}
export const usesNames = (e: Expr) => namesUsed(e).length > 0

/** What's given to a built-in pattern, by name, each for one of its `binds`. */
function given({ name, args }: Call, binds: string[]): Map<string, Expr> {
  const out = new Map<string, Expr>()
  for (const arg of args) {
    // as in any call, a name alone is for the bind with that name
    const label = arg.label ?? (arg.value.kind === 'id' ? arg.value.id : null)
    if (label === null) throw new Error(`\`${name}\`${binds.length ? `: this needs a label, e.g. ${name}(${binds.at(-1)}: 3)` : ' takes no arguments'}`)
    if (!binds.includes(label)) throw new Error(`\`${name}\` has no \`${label}\`${binds.length ? `: it has ${binds.map((b) => `\`${b}\``).join(' and ')}` : ''}`)
    if (out.has(label)) throw new Error(`\`${name}\`: \`${label}\` is given twice`)
    out.set(label, arg.value)
  }
  return out
}

/** The value of `e`, which is given to `name` as its `label`. */
function whole(e: Expr, name: string, label: string, { value, describe }: Around): number {
  const n = value(e)
  if (typeof n !== 'number' || !Number.isInteger(n)) throw new Error(`\`${name}\`: \`${label}\` is a whole number, got ${describe(n)}`)
  return n
}

/** The limits of a `nat`: each is one number. */
function natLimits(e: Call, around: Around): { min?: number; max?: number } {
  const out: { min?: number; max?: number } = {}
  for (const [label, v] of given(e, ['min', 'max'])) {
    if (v.kind === 'or' || isBuiltin(v)) throw new Error(`\`nat\`: \`${label}\` is one number, so it can't be a pattern`)
    out[label as 'min' | 'max'] = whole(v, 'nat', label, around)
  }
  return out
}

/** What a text's length can be: a number, a `nat`, or several with `|`. Each is a span of numbers, and how it's written. */
function lengthsOf(e: Expr, name: string, around: Around): { src: string; span: Span }[] {
  if (e.kind === 'or') return e.parts.flatMap((part) => lengthsOf(part, name, around))
  if (isBuiltin(e)) {
    const { src } = build(e, around)
    if (e.kind === 'id' && e.id === 'nat') return [{ src, span: spanOf({}) }]
    if (e.kind === 'call' && e.name === 'nat') return [{ src, span: spanOf(natLimits(e, around)) }]
    throw new Error(`\`${name}\`: \`length\` is a whole number, got ${src}`)
  }
  const n = whole(e, name, 'length', around)
  if (n < 0 && !usesNames(e)) throw new Error(`\`${name}(length: ${n})\` can never match: a length is 0 or more`)
  return [{ src: String(n), span: spanOf({ min: n, max: n }) }]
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
    if (e.name === 'nat') return natWithin(natLimits(e, around), usesNames(e))
    const base = builtins.get(e.name)!
    const length = given(e, base === bool ? [] : ['length']).get('length')
    if (!length) return base
    const lengths = lengthsOf(length, e.name, around)
    return withLength(base, lengths.map((l) => l.src).join(' | '), lengths.map((l) => l.span))
  }
  return around.named(e)
}

/** The pattern written as `src`, for the tests to look at it on its own. `values`: those of the names it uses. */
export function valuePattern(src: string, values: Record<string, unknown> = {}): ValuePattern {
  const value = (e: Expr): unknown => (e.kind === 'num' ? e.v : e.kind === 'str' ? (numberIn(e.v) ?? e.v) : e.kind === 'neg' || e.kind === 'binary' ? arithmetic(e, value as (e: Expr) => number) : e.kind === 'id' ? values[e.id] : undefined)
  return build((parseAs('bind', `x: ${src}`) as Bind).pattern, {
    named: () => {
      throw new Error(`only built-in patterns have a name here: ${src}`)
    },
    value,
    describe: (v) => JSON.stringify(v),
  })
}
