// The binds that a call leaves out. A pattern matches if there's some value for each that makes it fit, so what an element
// says about them is written down as facts, and this finds out if there are values that all of them are true for.

import { and, nat, natWithin, only, or, text, withLength, type ValuePattern } from '../patterns/index.ts'

/** A number, a variable's value (`fits`: what it has to be), or what's calculated from some. */
export type Calc = number | { var: string; fits: ValuePattern } | { op: '+' | '-' | '*'; l: Calc; r: Calc }

/** What has to be true of a value. `limit` is a `nat`'s and `length` a text's, and `exactly` is one number. */
export type Rule =
  | { kind: 'or' | 'and'; rules: Rule[] }
  | { kind: 'pattern'; pattern: ValuePattern }
  | { kind: 'limit'; min?: Calc; max?: Calc }
  | { kind: 'length'; rule: Rule }
  | { kind: 'exactly'; calc: Calc }

/** `value`: text, or what it's calculated from. */
export type Fact = { value: string | Calc; rule: Rule }

type Values = Record<string, unknown>

// ---- calculations -----------------------------------------------------------

export const varsOfCalc = (c: Calc): string[] => [...new Set(typeof c === 'number' ? [] : 'var' in c ? [c.var] : [...varsOfCalc(c.l), ...varsOfCalc(c.r)])]

/** As it's written in a spec. */
export function writtenCalc(c: Calc, name = (v: string) => v): string {
  if (typeof c === 'number') return String(c)
  if ('var' in c) return name(c.var)
  const side = (s: Calc, tight: boolean) => (typeof s === 'object' && 'op' in s && s.op !== '*' && tight ? `(${writtenCalc(s, name)})` : writtenCalc(s, name))
  return c.op === '-' && c.l === 0 ? `-${side(c.r, true)}` : `${side(c.l, c.op === '*')} ${c.op} ${side(c.r, c.op !== '+')}`
}

const resultOf = (c: Calc, values: Values): number => {
  if (typeof c === 'number') return c
  if ('var' in c) return Number(values[c.var])
  const [l, r] = [resultOf(c.l, values), resultOf(c.r, values)]
  return c.op === '+' ? l + r : c.op === '-' ? l - r : l * r
}

// how many times `name` is multiplied by itself: with 1, `c` is a straight line, and can be worked backwards
const power = (c: Calc, name: string): number =>
  typeof c === 'number' ? 0 : 'var' in c ? Number(c.var === name) : c.op === '*' ? power(c.l, name) + power(c.r, name) : Math.max(power(c.l, name), power(c.r, name))

// `c` as `times * name + plus`
function line(c: Calc, name: string, values: Values) {
  const plus = resultOf(c, { ...values, [name]: 0 })
  return { times: resultOf(c, { ...values, [name]: 1 }) - plus, plus }
}

const unknownIn = (c: Calc, values: Values) => varsOfCalc(c).filter((name) => values[name] === undefined)

// ---- what each unknown can be -------------------------------------------------

/** What fits each unknown that's mentioned. Several are alternatives: one is enough. */
type Ways = Map<string, ValuePattern>[]
const TRUE: Ways = [new Map()]
const FALSE: Ways = []
const truth = (yes: boolean) => (yes ? TRUE : FALSE)

const both = (as: Ways, bs: Ways): Ways =>
  as.flatMap((a) => bs.map((b) => new Map([...a, ...[...b].map(([name, p]): [string, ValuePattern] => [name, a.has(name) ? and(a.get(name)!, p) : p])])))
    .filter((way) => [...way.values()].every((p) => p.parts.length))

// what the unknown in `c` can be, for `c` to be at least, at most or exactly `n`
function compare(c: Calc, is: '>=' | '<=' | '==', n: number, values: Values): Ways {
  const unknown = unknownIn(c, values)
  if (unknown.length > 1) return TRUE // not known yet: a pattern further out finds out
  const { times, plus } = unknown.length ? line(c, unknown[0], values) : { times: 0, plus: resultOf(c, values) }
  if (times === 0) return truth(is === '>=' ? plus >= n : is === '<=' ? plus <= n : plus === n)
  const at = (n - plus) / times
  if (is === '==') return Number.isInteger(at) ? [new Map([[unknown[0], only(String(at), String(at))]])] : FALSE
  const limits = (is === '>=') === times > 0 ? { min: Math.ceil(at) } : { max: Math.floor(at) }
  return [new Map([[unknown[0], natWithin(limits, true)]])]
}

// what the unknowns in `rule` can be, for `value` to fit it
function waysFor(rule: Rule, value: string, values: Values): Ways {
  switch (rule.kind) {
    case 'pattern':
      return truth(rule.pattern.matches(value))
    case 'or':
      return rule.rules.flatMap((r) => waysFor(r, value, values))
    case 'and':
      return rule.rules.map((r) => waysFor(r, value, values)).reduce(both, TRUE)
    case 'length':
      return waysFor(rule.rule, String(value.length), values)
    case 'exactly':
      return compare(rule.calc, '==', Number(value), values)
    case 'limit': {
      if (!nat.matches(value)) return FALSE
      const min = rule.min === undefined ? TRUE : compare(rule.min, '<=', Number(value), values)
      return rule.max === undefined ? min : both(min, compare(rule.max, '>=', Number(value), values))
    }
  }
}

// every value that fits `rule`, which has no unknowns
function patternOf(rule: Rule, values: Values): ValuePattern {
  const n = (c: Calc | undefined) => (c === undefined ? undefined : resultOf(c, values))
  switch (rule.kind) {
    case 'pattern':
      return rule.pattern
    case 'or':
      return or(rule.rules.map((r) => patternOf(r, values)))
    case 'and':
      return rule.rules.map((r) => patternOf(r, values)).reduce((a, b) => and(a, b))
    case 'length':
      return withLength(text, patternOf(rule.rule, values))
    case 'exactly':
      return only(String(n(rule.calc)), String(n(rule.calc)))
    case 'limit':
      return natWithin({ min: n(rule.min), max: n(rule.max) }, true)
  }
}

const calcsIn = (rule: Rule): Calc[] =>
  'rules' in rule ? rule.rules.flatMap(calcsIn)
  : rule.kind === 'length' ? calcsIn(rule.rule)
  : rule.kind === 'exactly' ? [rule.calc]
  : rule.kind === 'limit' ? [rule.min, rule.max].filter((c) => c !== undefined)
  : []

// ---- facts --------------------------------------------------------------------

const calcsOf = ({ value, rule }: Fact): Calc[] => [...(typeof value === 'string' ? [] : [value]), ...calcsIn(rule)]

/** The variables that `facts` are about. */
export const varsOfFacts = (facts: Fact[]): string[] => [...new Set(facts.flatMap(calcsOf).flatMap(varsOfCalc))]

// what each of them has to be, whatever the facts say
function fitsOf(facts: Fact[]): Map<string, ValuePattern> {
  const out = new Map<string, ValuePattern>()
  const add = (c: Calc): void => {
    if (typeof c === 'number') return
    if ('op' in c) return [c.l, c.r].forEach(add)
    const known = out.get(c.var)
    out.set(c.var, known ? and(known, c.fits) : c.fits)
  }
  facts.flatMap(calcsOf).forEach(add)
  return out
}

/** The fact that says what a calculation is: `read` is the variable it was read as. */
export const equals = (read: string, fits: ValuePattern, calc: Calc): Fact => ({ value: { var: read, fits }, rule: { kind: 'exactly', calc } })

/** `values`, with those that `facts` settle, or undefined if nothing makes them all true. */
export function settle(facts: Fact[], values: Values): Values | undefined {
  const known = { ...values }
  const fits = fitsOf(facts)
  for (const [name, p] of fits) if (known[name] !== undefined && !p.matches(known[name] as string)) return undefined
  for (;;) {
    let ways: Ways = [new Map([...fits].filter(([name]) => known[name] === undefined))]
    for (const { value, rule } of facts) {
      const unknown = typeof value === 'string' ? [] : unknownIn(value, known)
      const open = calcsIn(rule).some((c) => unknownIn(c, known).length)
      if (!unknown.length) ways = both(ways, waysFor(rule, typeof value === 'string' ? value : 'var' in (value as object) ? (known[(value as { var: string }).var] as string) : String(resultOf(value, known)), known))
      // neither is on the element, so there's nothing to check it against
      else if (!open && typeof value === 'object' && 'var' in value) ways = both(ways, [new Map([[value.var, patternOf(rule, known)]])])
      if (!ways.length) return undefined
    }
    // one that can only be one value is known, which can settle others
    const settled = ways.length === 1 ? [...ways[0]].filter(([, p]) => p.parts.length === 1 && p.parts[0].size === 1) : []
    if (!settled.length) return known
    for (const [name, p] of settled) known[name] = p.all()[0]
  }
}

/** The variables that `facts` can't settle, and the calculation that's why. `isKnown`: whether a variable's value will be known. */
export function unsettled(facts: Fact[], isKnown: (name: string) => boolean): { names: string[]; calc: Calc } | undefined {
  const settled = new Set<string>()
  const unknown = (c: Calc) => varsOfCalc(c).filter((name) => !isKnown(name) && !settled.has(name))
  const exact = facts.flatMap(({ value, rule }) => (rule.kind === 'exactly' && typeof value === 'object' && !unknown(value).length ? [rule.calc] : []))
  for (let before = -1; before !== settled.size; ) {
    before = settled.size
    for (const c of exact) {
      const names = unknown(c)
      if (names.length === 1 && power(c, names[0]) === 1) settled.add(names[0])
    }
  }
  for (const { value, rule } of facts) {
    if (typeof value === 'object' && 'op' in value && unknown(value).length) return { names: unknown(value), calc: value }
    for (const calc of calcsIn(rule)) {
      const names = unknown(calc)
      if (names.length > 1 || (names.length === 1 && power(calc, names[0]) > 1)) return { names, calc }
    }
  }
}
