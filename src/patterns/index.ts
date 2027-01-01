// Patterns about values: what goes after a colon. spec/patterns/ is the reference for what they mean.

import { parse, parseAs, type Bind, type Expr } from '../lang/parser.ts'
import { bool } from './bool.ts'
import { definitionOf, Definitions, isMany, type Definition } from './definitions.ts'
import { and, only, or } from './join.ts'
import { isNamed, noteUses, sameUse } from './named.ts'
import { nat, natWithin, numberIn } from './nat.ts'
import { ValuePattern } from './pattern.ts'
import { rawstring, text, withLength } from './text.ts'
import { written } from './written.ts'

export { and, or, only, overlap, without } from './join.ts'
export { definitionOf, Definitions, isInner, isMany, nameOf, ruleOf, type Definition } from './definitions.ts'
export { isNamed, namedBy, noteUses } from './named.ts'
export { nat, natWithin, number, numberIn } from './nat.ts'
export { text, withLength } from './text.ts'
export { ValuePattern } from './pattern.ts'

export const builtins: ReadonlyMap<string, ValuePattern> = new Map([nat, bool, text, rawstring].map((p) => [p.src, p]))

type Call = Expr & { kind: 'call' }

/** What a pattern's syntax needs from around it. */
export type Around = {
  /** what a name that isn't built in refers to, or `State.open` */
  named(e: Expr): ValuePattern
  /** the value of an expression */
  value(e: Expr): unknown
  /** the patterns about values that the spec defines */
  definitions?: Definitions
  /** whether a name alone is a value, as in `pattern Is(a: text) is a` */
  isBind?(name: string): boolean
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
  if (e.kind === 'id') return isPattern(e) ? [] : [e.id]
  if (e.kind === 'neg') return namesUsed(e.e)
  if (e.kind === 'binary') return [...namesUsed(e.l), ...namesUsed(e.r)]
  if (e.kind === 'or' || e.kind === 'and') return e.parts.flatMap(namesUsed)
  if (e.kind === 'call') return e.args.flatMap((a) => namesUsed(a.value))
  return []
}
export const usesNames = (e: Expr) => namesUsed(e).length > 0

/** What's given in a bind's pattern that uses names: its limits. */
export const limitsIn = (e: Expr): Expr[] => (e.kind === 'or' || e.kind === 'and' ? e.parts.flatMap(limitsIn) : e.kind === 'call' ? e.args.map((a) => a.value).filter(usesNames) : [])
/** The same pattern without them. */
export const withoutLimits = (e: Expr): Expr =>
  e.kind === 'or' || e.kind === 'and' ? { ...e, parts: e.parts.map(withoutLimits) }
  : e.kind === 'call' && usesNames(e) ? sameUse(e, { ...e, args: e.args.filter((a) => !usesNames(a.value)) })
  : e

/** The `value` that a call gives, if it does: the thing its pattern has to match. */
export const valueIn = (e: Call) => e.args.find((a) => a.label === 'value' || (a.label === null && a.value.kind === 'id' && a.value.id === 'value'))?.value
/** The same call without it. */
export const withoutValue = (e: Call) => sameUse(e, { ...e, args: e.args.filter((a) => a.value !== valueIn(e)) }) as Call
/** The one value that `e`, a pattern about values used as a condition, is asked about. */
export function valueAsked(e: Call): Expr {
  const value = valueIn(e)
  if (!value) throw new Error(`\`${e.name}\` is about a value, so say which: ${e.name}(value: ...)`)
  if (isMany(value)) throw new Error(`${e.name}: \`value\` is one value here, not a pattern`)
  return value
}
export const beforeTheColon = (name: string) => `${name}: \`value\` is what's before the colon, so it can't be given`

/** What's given to a built-in pattern, by name, each for one of its `binds`. */
function given({ name, args }: Call, binds: string[]): Map<string, Expr> {
  const out = new Map<string, Expr>()
  for (const arg of args) {
    // as in any call, a name alone is for the bind with that name
    const label = arg.label ?? (arg.value.kind === 'id' ? arg.value.id : null)
    if (label === null) throw new Error(`\`${name}\`${binds.length ? `: this needs a label, e.g. ${name}(${binds.at(-1)}: 3)` : ' takes no arguments'}`)
    if (label === 'value') throw new Error(beforeTheColon(name))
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
    if (v.kind === 'or' || v.kind === 'and' || isPattern(v)) throw new Error(`\`nat\`: \`${label}\` is one number, so it can't be a pattern`)
    out[label as 'min' | 'max'] = whole(v, 'nat', label, around)
  }
  return out
}

/** What a text's length can be: a number, a `nat`, or several with `|` and `&`. */
function lengthOf(e: Expr, name: string, around: Around): ValuePattern {
  if (e.kind === 'or' || e.kind === 'and') return joined(e, (part) => lengthOf(part, name, around))
  if (isPattern(e)) {
    const p = build(e, around)
    if (!p.parts.every((part) => part.kind === 'nat' || (part.kind === 'one' && nat.matches(part.text)))) throw new Error(`\`${name}\`: \`length\` is a whole number, got ${p.src}`)
    return p
  }
  const n = whole(e, name, 'length', around)
  if (n < 0 && !usesNames(e)) throw new Error(`\`${name}(length: ${n})\` can never match: a length is 0 or more`)
  return n < 0 ? new ValuePattern(String(n), []) : only(String(n), String(n))
}

/** `p & q` as it's written: what's joined with `|` or `&` itself has brackets. */
export const joinedSrc = (e: Joined, srcs: string[]) =>
  srcs.map((src, i) => (e.parts[i].kind === 'or' || (e.parts[i].kind === 'and' && e.kind === 'and') ? `(${src})` : src)).join(e.kind === 'or' ? ' | ' : ' & ')

type Joined = Expr & { kind: 'or' | 'and' }
function joined(e: Joined, pattern: (part: Expr) => ValuePattern): ValuePattern {
  const patterns = e.parts.map(pattern)
  const src = joinedSrc(e, patterns.map((p) => p.src))
  return new ValuePattern(src, (e.kind === 'or' ? or(patterns) : patterns.reduce((p, q) => and(p, q))).parts)
}

/** What's wrong with `e` when nothing fits it, written as `src`. */
export const neverMatches = (e: Expr, src: string) =>
  `\`${src}\` can never match${e.kind === 'and' ? `: nothing fits ${e.parts.length === 2 ? 'both' : 'all of them'}` : ''}`

/** Whether `e` is a built-in pattern: `nat`, `nat(max: 3)`. */
export const isBuiltin = (e: Expr) => builtins.has(e.kind === 'id' ? e.id : e.kind === 'call' ? e.name : '')

/** Whether `e` says what fits, as a built-in pattern or one of the spec's own does: `nat(max: 3)`, `Digit`. */
export const isPattern = (e: Expr) => isBuiltin(e) || isNamed(e)

/**
 * The pattern a piece of syntax stands for. Throws an error that says what's wrong with it, if something is. `orNothing`: it's one
 * side of a `|`, which can be one that nothing fits.
 */
export function build(e: Expr, around: Around, orNothing = false): ValuePattern {
  const p = built(e, around)
  // computed limits can leave nothing, and then it just doesn't match
  if (!orNothing && !p.parts.length && !usesNames(e)) throw new Error(neverMatches(e, p.src))
  return p
}

// (inside a `|`, a part that nothing fits is left out)
function built(e: Expr, around: Around): ValuePattern {
  // (with names somewhere else in an `&`, this part still can't match whatever they are)
  if (e.kind === 'and' && usesNames(e)) return joined(e, (part) => build(part, around))
  if (e.kind === 'or' || e.kind === 'and') return joined(e, (part) => built(part, around))
  if (e.kind === 'num' || e.kind === 'bool') return only(String(e.v), String(e.v))
  if (e.kind === 'str') return only(e.v, JSON.stringify(e.v))
  if (e.kind === 'id' && isBuiltin(e)) return builtins.get(e.id)!
  if (e.kind === 'call' && isBuiltin(e)) {
    if (e.name === 'nat') return natWithin(natLimits(e, around), usesNames(e), written(e))
    const base = builtins.get(e.name)!
    const length = given(e, base === bool ? [] : ['length']).get('length')
    return length ? withLength(base, lengthOf(length, e.name, around)) : base
  }
  return isNamed(e) ? around.definitions!.call(e, around) : around.named(e)
}

/**
 * The pattern written as `src`, for the tests to look at it on its own. `values`: those of the names it uses. `define`: the
 * definitions of the patterns it uses by name.
 */
export function valuePattern(src: string, values: Record<string, unknown> = {}, define = ''): ValuePattern {
  const defined = new Map(parse(define).flatMap((d): [string, Definition][] => (d.kind === 'pattern_definition' ? [[d.id, definitionOf(d)]] : [])))
  const { pattern } = parseAs('bind', `x: ${src}`) as Bind
  noteUses([pattern, ...defined.values()], defined)
  const value = (e: Expr): unknown => (e.kind === 'num' ? e.v : e.kind === 'str' ? (numberIn(e.v) ?? e.v) : e.kind === 'neg' || e.kind === 'binary' ? arithmetic(e, value as (e: Expr) => number) : e.kind === 'id' ? values[e.id] : undefined)
  const around: Around = {
    named: (e) => {
      throw new Error(`unknown pattern \`${e.kind === 'id' ? e.id : src}\``)
    },
    value,
    describe: (v) => JSON.stringify(v),
  }
  const definitions = new Definitions(defined, around)
  for (const name of defined.keys()) definitions.check(name)
  return build(pattern, { ...around, definitions })
}
