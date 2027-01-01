// The patterns about values that a spec defines, and calls to them: `pattern AtMost(n: nat) is nat(max: n)`, `AtMost(n: 3)`.

import { matchArgs } from '../lang/args.ts'
import type { Arg, Bind, Cond, Decl, Expr } from '../lang/parser.ts'
import { beforeTheColon, build, builtins, isBuiltin, isPattern, limitsIn, neverMatches, usesNames, valueAsked, valueIn, withoutLimits, withoutValue, type Around } from './index.ts'
import { and, only, overlap } from './join.ts'
import { nat, number, numberIn } from './nat.ts'
import { ValuePattern } from './pattern.ts'
import { namedBy } from './named.ts'
import { calcsIn, Endless, equalTo, patternOf, varsOfCalc, writtenCalc, type Calc, type Rule, type Variable } from './rules.ts'
import { text } from './text.ts'

export type Definition = { id: string; binds: Bind[]; listsValue: boolean; where: Cond[]; body: Expr; line: number }
/** A definition as it's written, with `value` apart from its binds: that isn't given like the others. */
export const definitionOf = ({ id, binds, where, body, line }: Decl & { kind: 'pattern_definition' }): Definition =>
  ({ id, binds: binds.filter((b) => b.pattern !== null), listsValue: binds.some((b) => b.pattern === null), where, body, line })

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

  /** `around`: what the definitions need from around them. `wrong`: a mistake in one of them, at `line`. */
  constructor(
    private readonly all: ReadonlyMap<string, Definition>,
    private readonly around: Omit<Around, 'value' | 'definitions'>,
    private readonly wrong: (e: Error, line: number) => Error = (e) => e,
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
    let line = d.line
    try {
      for (const b of d.binds) this.base(b)
      const binds = new Map(d.binds.map((b) => [b.id, this.base(b)]))
      const value = (e: Expr): unknown => {
        if (e.kind === 'id') {
          const pattern = binds.get(e.id)
          if (!pattern && e.id === 'value') throw new Error(d.listsValue ? '`value` can only be mentioned in a `where`' : `to use \`value\`, list it with the parameters: ${name}(${[...d.binds.map((b) => b.id), 'value'].join(', ')})`)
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
      if (d.listsValue) binds.set('value', this.ofBody(d))
      for (const c of d.where) {
        line = c.line
        checkCondition(c, around, (e) => (e.kind === 'id' ? binds.get(e.id)! : e.kind === 'neg' || e.kind === 'binary' ? number : textPattern(textIn(e, around))))
      }
      line = d.line
      this.checked.add(name)
      if (!d.binds.length) this.make(d, pattern)
    } catch (e) {
      this.checked.delete(name)
      throw this.wrong(e as Error, line)
    } finally {
      this.checking.pop()
    }
  }

  // one with no binds always means the same. `body`: what fits without its `where`
  private make(d: Definition, body: ValuePattern) {
    if (!d.where.length) return void this.made.set(d.id, new ValuePattern(d.id, body.parts))
    try {
      const { parts } = patternOf(this.ruleFor(d, [], { ...this.around, definitions: this, value: literal }))
      if (!parts.length) throw new Error(neverMatches(d.body, d.id))
      this.made.set(d.id, new ValuePattern(d.id, parts))
    } catch (e) {
      if (!(e instanceof Endless)) throw e // (a use says so, if it has to know)
    }
  }

  // what `value` can be, before the limits that are binds and the `where`
  private bodies = new WeakMap<Definition, ValuePattern>()
  private ofBody(d: Definition): ValuePattern {
    let found = this.bodies.get(d)
    if (!found) {
      const binds = new Map(d.binds.map((b) => [b.id, this.base(b)]))
      try {
        found = build(withoutLimits(d.body), { ...this.around, definitions: this, value: literal, named: (e) => (e.kind === 'id' && binds.get(e.id)) || this.around.named(e) })
      } catch (e) {
        if (!(e instanceof Endless)) throw e
        found = text
      }
      this.bodies.set(d, found)
    }
    return found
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
      e.message = v.bind === 'value' ? `what fits ${src} can't be worked out from its \`where\`` : `what fits ${src} can't be worked out for every \`${v.bind}\`: give it a value, ${v.pattern}(${v.bind}: ...)`
      throw e
    }
  }

  /** What `e`, a use of one of these, asks of a value. */
  rule(e: Expr, around: Around): Rule {
    const name = namedBy(e)!
    this.check(name)
    if (e.kind === 'call' && valueIn(e)) throw new Error(beforeTheColon(name))
    return this.ruleFor(this.all.get(name)!, e.kind === 'call' ? e.args : [], around)
  }
  private ruleFor(d: Definition, args_: Arg[], around: Around): Rule {
    const name = d.id
    const args = matchArgs(name, d.binds.map((b) => b.id), args_)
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
    const body = ruleOf(d.body, inside)
    if (!d.where.length) return { kind: 'and', rules: [...rules, body] }
    // in its `where`, the value has a name
    const it: Variable = { var: `${name}#${call}.value`, fits: this.ofBody(d) }
    given.set('value', it)
    const where = d.where.map((c) => conditionRule(c, inside, (text) => ({ var: `${name}#${call}.text`, fits: only(text, text) })))
    const rule: Rule = { kind: 'and', rules: [...rules, ...where, body] }
    return where.some((r) => calcsIn(r).some((c) => varsOfCalc(c).includes(it.var))) ? { kind: 'named', as: it, rule } : rule
  }
}

// ---- what a `where` says ------------------------------------------------------------

// each pair of values that `c` compares: a tuple is several
function pairsIn(c: Cond & { kind: 'compare' }): [Expr, Expr][] {
  const [l, r] = [c.l, c.r] as Expr[] // (never a `len`: that's about the page)
  if (l.kind !== 'tuple' && r.kind !== 'tuple') return [[l, r]]
  if (l.kind !== 'tuple' || r.kind !== 'tuple') throw new Error(`can't compare a tuple with a single value`)
  if (l.items.length !== r.items.length) throw new Error(`can't compare tuples of different lengths: ${l.items.length} and ${r.items.length}`)
  return l.items.map((item, i) => [item, r.items[i]])
}
// (an enum's case, until they go)
const textIn = (e: Expr, around: Around) => (e.kind === 'case' ? around.named(e).all()[0] : String(around.value(e)))
const textPattern = (text: string) => only(text, numberIn(text) === undefined && text !== 'true' && text !== 'false' ? JSON.stringify(text) : text)

// the mistakes in `c`. `possible`: what the value of an expression can be
function checkCondition(c: Cond, around: Around, possible: (e: Expr) => ValuePattern) {
  const said = (e: Expr) => (e.kind === 'id' ? `\`${e.id}\`, which is ${possible(e).src}` : possible(e).src)
  const comma = (e: Expr) => (e.kind === 'id' ? ',' : '')
  if (c.kind === 'call') {
    if (!isPattern(c)) return void around.named(c)
    const value = valueAsked(c)
    around.value(value)
    const rest = withoutValue(c)
    const fits = unlessEndless(() => build(rest, around))
    if (fits && !usesNames(rest) && !overlap(possible(value), fits)) throw new Error(`this can never be true: ${said(value)}${comma(value)} never fits ${fits.src}`)
    return
  }
  if (c.kind !== 'compare') return
  for (const [l, r] of pairsIn(c)) {
    for (const e of [l, r]) around.value(e)
    // (two that differ may always do, but not when they're of another kind)
    const of = (e: Expr) => (c.op === '==' || e.kind !== 'id' ? possible(e) : isNats(possible(e)) ? nat : text)
    if ((l.kind === 'id' || r.kind === 'id') && !overlap(of(l), of(r))) throw new Error(`these are never the same: ${said(l)}${comma(l)} and ${said(r)}`)
  }
}
function unlessEndless<T>(make: () => T): T | undefined {
  try {
    return make()
  } catch (e) {
    if (e instanceof Endless) return undefined
    throw e
  }
}

// what `c` asks of the value that's matched, which `around.value` knows as a variable. `named`: a variable that can only be that text
function conditionRule(c: Cond, around: Around, named: (text: string) => Variable): Rule {
  const isIt = (e: Expr) => e.kind === 'id' && e.id === 'value'
  const side = (e: Expr): string | Calc => (e.kind === 'case' ? textIn(e, around) : (around.value(e) as string | Calc))
  const about = (e: Expr, rule: Rule): Rule => {
    if (isIt(e)) return rule
    const v = side(e)
    return { kind: 'where', value: typeof v === 'string' ? named(v) : v, rule }
  }
  if (c.kind === 'call') return about(valueIn(c)!, ruleOf(withoutValue(c), around))
  if (c.kind !== 'compare') throw new Error("the parser keeps what's about the page out of a pattern's `where`")
  const pairs = pairsIn(c)
  if (c.op === '!=') return { kind: 'or', rules: pairs.map(([l, r]) => ({ kind: 'differ', l: side(l), r: side(r) })) }
  return { kind: 'and', rules: pairs.map(([l, r]) => (isIt(r) ? equalTo(side(l)) : about(l, equalTo(side(r))))) }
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
