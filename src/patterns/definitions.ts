// The patterns about values that a spec defines, and calls to them: `pattern AtMost(n: nat) is nat(max: n)`, `AtMost(n: 3)`.

import { matchArgs } from '../lang/args.ts'
import type { Bind, Expr } from '../lang/parser.ts'
import { beforeTheColon, build, builtins, isBuiltin, isPattern, limitsIn, usesNames, valueIn, withoutLimits, type Around } from './index.ts'
import { and, only, overlap } from './join.ts'
import { nat, numberIn } from './nat.ts'
import { ValuePattern } from './pattern.ts'
import { namedBy } from './named.ts'
import { Endless, patternOf, writtenCalc, type Calc, type Rule, type Variable } from './rules.ts'
import { text } from './text.ts'

export type Definition = { id: string; binds: Bind[]; body: Expr }

/** A value that isn't known yet, and what it fits: while a definition is checked on its own. */
type Unknown = { pattern: ValuePattern; written?: string }
const isUnknown = (v: unknown): v is Unknown => typeof v === 'object' && v !== null && 'pattern' in v && !('kind' in v)
const isCalc = (v: unknown): v is Exclude<Calc, number> => typeof v === 'object' && v !== null && ('var' in v || 'op' in v)

const isNats = (p: ValuePattern) => p.parts.every((part) => part.kind === 'nat' || (part.kind === 'one' && nat.matches(part.text)))
// whether `e` says what fits, and isn't a value
export const isMany = (e: Expr): boolean => e.kind === 'or' || e.kind === 'and' || isPattern(e)

/** A variable that a call made for a bind it left out, or gave a pattern: `AtMost#3.n`. Nothing else can say what it is. */
export const isInner = (name: string) => name.includes('#')
/** What a message calls a variable: the pattern it's from, and its bind. */
export const nameOf = (variable: string) => {
  const dot = variable.lastIndexOf('.')
  return { pattern: variable.slice(0, dot).replace(/#\d+$/, ''), bind: variable.slice(dot + 1) }
}

export class Definitions {
  private made = new Map<string, ValuePattern>() // those with no binds
  private bases = new WeakMap<Bind, ValuePattern>()
  private checked = new Set<string>()
  private checking: string[] = []
  private last = 0

  /** `around`: what the definitions need from around them. `wrong`: a mistake in one of them. */
  constructor(
    private readonly all: ReadonlyMap<string, Definition>,
    private readonly around: Omit<Around, 'value' | 'definitions'>,
    private readonly wrong: (e: Error, d: Definition) => Error = (e) => e,
  ) {}

  /** Finds the mistakes in a definition, also if nothing uses it. They can be in any order. */
  check(name: string) {
    if (this.checked.has(name)) return
    const at = this.checking.indexOf(name)
    if (at >= 0) {
      const through = this.checking.slice(at + 1).map((n) => `\`${n}\``)
      throw new Error(`\`${name}\` is defined as itself${through.length ? `, through ${through.join(' and ')}` : ''}`)
    }
    const d = this.all.get(name)!
    this.checking.push(name)
    try {
      for (const b of d.binds) this.base(b)
      const binds = new Map(d.binds.map((b) => [b.id, this.base(b)]))
      const value = (e: Expr): unknown => {
        if (e.kind === 'id') {
          const pattern = binds.get(e.id)
          if (!pattern) throw new Error(`unknown name \`${e.id}\``)
          return isNats(pattern) ? 0 : ({ pattern, written: `\`${e.id}\`, which is ${pattern.src}` } satisfies Unknown)
        }
        if (e.kind !== 'neg' && e.kind !== 'binary') return literal(e)
        for (const side of e.kind === 'neg' ? [e.e] : [e.l, e.r]) {
          const v = value(side)
          if (typeof v !== 'number') throw new Error(`arithmetic needs numbers, got ${describe(v)}`)
        }
        return 0
      }
      const describe = (v: unknown) => (isUnknown(v) && v.written ? v.written : this.around.describe(v))
      const around: Around = { ...this.around, describe, value, definitions: this, named: (e) => (e.kind === 'id' && binds.get(e.id)) || this.around.named(e) }
      const pattern = build(d.body, around)
      if (!d.binds.length) this.made.set(name, new ValuePattern(name, pattern.parts))
      this.checked.add(name)
    } catch (e) {
      throw this.wrong(e as Error, d)
    } finally {
      this.checking.pop()
    }
  }

  // what a bind has to be, without the limits that are other binds
  private base(b: Bind): ValuePattern {
    let base = this.bases.get(b)
    if (!base) {
      const around: Around = { ...this.around, definitions: this, value: literal }
      try {
        base = build(withoutLimits(b.pattern), around)
      } catch (e) {
        if (!(e instanceof Endless) || !limitsIn(b.pattern).length) throw e
        base = text // its limits say the rest
      }
      this.bases.set(b, base)
    }
    return base
  }

  /** The pattern that `e`, a use of one of these, stands for. */
  call(e: Expr, around: Around): ValuePattern {
    const name = namedBy(e)!
    this.check(name)
    const made = this.made.get(name)
    if (made && (e.kind === 'id' || !(e as Expr & { kind: 'call' }).args.length)) return made
    const args = e.kind === 'call' ? e.args : []
    const src = args.length ? `${name}(${args.map((a) => `${a.label ?? (a.value as Expr & { kind: 'id' }).id}: ${isMany(a.value) ? build(a.value, around).src : around.describe(around.value(a.value))}`).join(', ')})` : name
    try {
      return new ValuePattern(src, patternOf(this.rule(e, around)).parts)
    } catch (e) {
      if (!(e instanceof Endless)) throw e
      const v = nameOf(e.variable)
      e.message = `what fits ${src} can't be worked out for every \`${v.bind}\`: give it a value, ${v.pattern}(${v.bind}: ...)`
      throw e
    }
  }

  /** What `e`, a use of one of these, asks of a value. */
  rule(e: Expr, around: Around): Rule {
    const name = namedBy(e)!
    this.check(name)
    const d = this.all.get(name)!
    if (e.kind === 'call' && valueIn(e)) throw new Error(beforeTheColon(name))
    const args = matchArgs(name, d.binds.map((b) => b.id), e.kind === 'call' ? e.args : [])
    const call = ++this.last
    const given = new Map<string, string | Calc>()
    const rules: Rule[] = []
    // (a text is a variable too: one that can only be that)
    const calc = (id: string): Calc => {
      const v = given.get(id)!
      return typeof v === 'string' ? { var: `${name}#${call}.${id}`, fits: only(v, v) } : v
    }
    for (const b of d.binds) {
      const base = this.base(b)
      const some = (fits: ValuePattern) => given.set(b.id, fits.parts.length === 1 && fits.size === 1 ? valueOf(fits.all()[0]) : { var: `${name}#${call}.${b.id}`, fits })
      const wrong = (got: string) => new Error(`${name}: \`${b.id}\` is ${b.pattern.kind === 'id' || builtins.has(base.src) ? 'a ' : ''}${base.src}, got ${got}`)
      const a = args.get(b.id)?.value
      if (!a) some(base)
      else if (isMany(a)) {
        if (usesNames(a)) {
          some(base)
          rules.push({ kind: 'where', value: calc(b.id), rule: ruleOf(a, around) })
        } else {
          const pattern = build(a, around)
          const fits = and(base, pattern)
          if (!fits.parts.length) throw wrong(pattern.src)
          some(fits)
        }
      } else {
        const v = around.value(a)
        if (isCalc(v)) {
          given.set(b.id, v)
          if (!('var' in v && v.fits.src === base.src)) rules.push({ kind: 'where', value: v, rule: { kind: 'pattern', pattern: base } })
        } else if (isUnknown(v)) {
          if (isNats(base) || !overlap(v.pattern, base)) throw wrong(around.describe(v))
          some(and(v.pattern, base))
        } else {
          if (!base.matches(String(v))) {
            if (!usesNames(a)) throw wrong(around.describe(v))
            return { kind: 'or', rules: [] } // nothing fits
          }
          given.set(b.id, valueOf(String(v)))
        }
      }
    }
    const value = (e: Expr): unknown => {
      if (e.kind === 'id') return given.get(e.id)
      if (e.kind === 'neg') return calculated('-', 0, value(e.e) as Calc)
      return e.kind === 'binary' ? calculated(e.op, value(e.l) as Calc, value(e.r) as Calc) : literal(e)
    }
    const inside: Around = { ...this.around, definitions: this, value, describe: (v) => (isCalc(v) ? writtenCalc(v, (n) => nameOf(n).bind) : this.around.describe(v)), isBind: (name) => given.has(name) }
    for (const b of d.binds) if (limitsIn(b.pattern).length) rules.push({ kind: 'where', value: calc(b.id), rule: ruleOf(b.pattern, inside) })
    return { kind: 'and', rules: [...rules, ruleOf(d.body, inside)] }
  }
}

const literal = (e: Expr): unknown => (e.kind === 'num' ? e.v : e.kind === 'str' ? (numberIn(e.v) ?? e.v) : e.kind === 'bool' ? String(e.v) : e.kind === 'neg' ? -(literal(e.e) as number) : e.kind === 'binary' ? calculated(e.op, literal(e.l) as number, literal(e.r) as number) : undefined)
const valueOf = (text: string): string | number => numberIn(text) ?? text
const calculated = (op: '+' | '-' | '*', l: Calc, r: Calc): Calc => (typeof l === 'number' && typeof r === 'number' ? (op === '+' ? l + r : op === '-' ? l - r : l * r) : { op, l, r })

/** What `e`, a pattern about values, asks of a value. `around.value` can give a `Calc`, for what isn't known. */
export function ruleOf(e: Expr, around: Around): Rule {
  if (e.kind === 'or' || e.kind === 'and') return { kind: e.kind, rules: e.parts.map((part) => ruleOf(part, around)) }
  if (e.kind === 'id' && around.isBind?.(e.id)) {
    const v = around.value(e) as string | Calc
    if (typeof v === 'object') return 'var' in v ? { kind: 'same', as: v as Variable } : { kind: 'exactly', calc: v }
    return { kind: 'pattern', pattern: only(String(v), '') }
  }
  if (!isBuiltin(e) && isPattern(e)) return around.definitions!.rule(e, around)
  if (e.kind !== 'call' || !usesNames(e)) return { kind: 'pattern', pattern: build(e, around) }
  const given = new Map(e.args.map((a) => [a.label ?? (a.value as Expr & { kind: 'id' }).id, a.value]))
  const calc = (e: Expr | undefined) => e && (around.value(e) as Calc) // (that they're numbers has been checked)
  if (e.name === 'nat') return { kind: 'limit', min: calc(given.get('min')), max: calc(given.get('max')) }
  const length = (e: Expr): Rule => (e.kind === 'or' || e.kind === 'and' ? { kind: e.kind, rules: e.parts.map(length) } : isMany(e) ? ruleOf(e, around) : { kind: 'exactly', calc: calc(e)! })
  return { kind: 'length', base: builtins.get(e.name)!, rule: length(given.get('length')!) }
}
