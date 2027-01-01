// What a pattern about values asks of a value, when some of it isn't known: a bind that was left out, or is read from the page.
// Two things are asked of a rule: what the unknowns can be for one value to fit (`waysFor`), and every value that fits for
// some value of each unknown (`patternOf`).

import { and, except, natsIn, only } from './join.ts'
import { nat, natPart, natWithin, numberIn } from './nat.ts'
import { ANY, ValuePattern, type Part, type Span } from './pattern.ts'
import { text, withLength } from './text.ts'

/** A number, a variable's value (`fits`: what it has to be), or what's calculated from some. */
export type Calc = number | Variable | { op: '+' | '-' | '*'; l: Calc; r: Calc }
export type Variable = { var: string; fits: ValuePattern }

/**
 * What has to be true of a value. `limit` is a `nat`'s, and `length` a text's. `exactly` is one number, and `same` the value of a
 * variable. `where` is about another value, not this one, and `differ` about two others.
 */
export type Rule =
  | { kind: 'or' | 'and'; rules: Rule[] }
  | { kind: 'pattern'; pattern: ValuePattern }
  | { kind: 'limit'; min?: Calc; max?: Calc }
  | { kind: 'length'; base: ValuePattern; rule: Rule }
  | { kind: 'exactly'; calc: Calc }
  | { kind: 'same'; as: Variable }
  | { kind: 'where'; value: Calc; rule: Rule }
  | Differ
  // what `rule` asks, where the value it's about has a name
  | { kind: 'named'; as: Variable; rule: Rule }
export type Differ = { kind: 'differ'; l: string | Calc; r: string | Calc }

/** A rule for a value that's the same as `v`. */
export const equalTo = (v: string | Calc): Rule =>
  typeof v === 'string' ? { kind: 'pattern', pattern: only(v, '') } : typeof v === 'object' && 'var' in v ? { kind: 'same', as: v } : { kind: 'exactly', calc: v }

export type Values = Record<string, unknown>

// ---- calculations -----------------------------------------------------------

export const varsOfCalc = (c: Calc): string[] => [...new Set(typeof c === 'number' ? [] : 'var' in c ? [c.var] : [...varsOfCalc(c.l), ...varsOfCalc(c.r)])]

/** As it's written in a spec. */
export function writtenCalc(c: Calc, name = (v: string) => v): string {
  if (typeof c === 'number') return String(c)
  if ('var' in c) return name(c.var)
  const side = (s: Calc, tight: boolean) => (typeof s === 'object' && 'op' in s && s.op !== '*' && tight ? `(${writtenCalc(s, name)})` : writtenCalc(s, name))
  return c.op === '-' && c.l === 0 ? `-${side(c.r, true)}` : `${side(c.l, c.op === '*')} ${c.op} ${side(c.r, c.op !== '+')}`
}

export const resultOf = (c: Calc, values: Values): number => {
  if (typeof c === 'number') return c
  if ('var' in c) return Number(values[c.var])
  const [l, r] = [resultOf(c.l, values), resultOf(c.r, values)]
  return c.op === '+' ? l + r : c.op === '-' ? l - r : l * r
}

// how many times `name` is multiplied by itself: with 1, `c` is a straight line, and can be worked backwards
export const power = (c: Calc, name: string): number =>
  typeof c === 'number' ? 0 : 'var' in c ? Number(c.var === name) : c.op === '*' ? power(c.l, name) + power(c.r, name) : Math.max(power(c.l, name), power(c.r, name))

// `c` as `times * name + plus`
function line(c: Calc, name: string, values: Values) {
  const plus = resultOf(c, { ...values, [name]: 0 })
  return { times: resultOf(c, { ...values, [name]: 1 }) - plus, plus }
}

export const unknownIn = (c: Calc, values: Values) => varsOfCalc(c).filter((name) => values[name] === undefined)

// ---- what the unknowns can be, for one value --------------------------------------

/** What fits each unknown that's mentioned. Several are alternatives: one is enough. */
export type Ways = Map<string, ValuePattern>[]
const TRUE: Ways = [new Map()]
const FALSE: Ways = []
const truth = (yes: boolean) => (yes ? TRUE : FALSE)

export const both = (as: Ways, bs: Ways): Ways =>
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

// what the unknown in `c` can be, for `c` to fit `p`
function fitting(c: Calc, p: ValuePattern, values: Values): Ways {
  const [name] = unknownIn(c, values)
  if (name === undefined) return truth(p.matches(textOf(c, values)))
  if (typeof c === 'object' && 'var' in c) return [new Map([[name, p]])]
  return p.parts.flatMap((part) => {
    if (part.kind === 'number' && part.length.lo <= 1 && part.length.hi === Infinity && !part.except.length) return TRUE
    if (part.kind === 'one') return compare(c, '==', numberIn(part.text) ?? NaN, values)
    const nats = part.kind === 'nat' ? [part] : natsIn(part)
    return nats.flatMap(({ span }) => both(compare(c, '>=', span.lo, values), span.hi === Infinity ? TRUE : compare(c, '<=', span.hi, values)))
  })
}

/** The value of `c` as text, once everything in it is known. */
export const textOf = (c: Calc, values: Values): string => (typeof c === 'object' && 'var' in c ? (values[c.var] as string) : String(resultOf(c, values)))

/** What the unknowns in `rule` can be, for `value` to fit it. */
export function waysFor(rule: Rule, value: string, values: Values): Ways {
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
      return compare(rule.calc, '==', numberIn(value) ?? NaN, values)
    case 'same':
      return values[rule.as.var] === undefined ? [new Map([[rule.as.var, only(value, value)]])] : truth(values[rule.as.var] === value)
    case 'where':
      if (!unknownIn(rule.value, values).length) return waysFor(rule.rule, textOf(rule.value, values), values)
      return varsOfRule(rule.rule).some((v) => values[v.var] === undefined) ? TRUE : fitting(rule.value, patternOf(rule.rule, values), values)
    case 'named':
      return waysFor(rule.rule, value, { ...values, [rule.as.var]: value })
    case 'differ': {
      const [l, r] = [rule.l, rule.r].map((v) => (typeof v === 'string' ? v : unknownIn(v, values).length ? undefined : textOf(v, values)))
      return l === undefined || r === undefined ? TRUE : truth(l !== r) // (not known yet: a pattern further out finds out)
    }
    case 'limit': {
      if (!nat.matches(value)) return FALSE
      const min = rule.min === undefined ? TRUE : compare(rule.min, '<=', Number(value), values)
      return rule.max === undefined ? min : both(min, compare(rule.max, '>=', Number(value), values))
    }
  }
}

/** Every calculation in `rule`. */
export const calcsIn = (rule: Rule): Calc[] =>
  'rules' in rule ? rule.rules.flatMap(calcsIn)
  : rule.kind === 'length' ? calcsIn(rule.rule)
  : rule.kind === 'where' ? [rule.value, ...calcsIn(rule.rule)]
  : rule.kind === 'named' ? [rule.as, ...calcsIn(rule.rule)]
  : rule.kind === 'differ' ? [rule.l, rule.r].filter((v) => typeof v !== 'string')
  : rule.kind === 'same' ? [rule.as]
  : rule.kind === 'exactly' ? [rule.calc]
  : rule.kind === 'limit' ? [rule.min, rule.max].filter((c) => c !== undefined)
  : []
/** Every `where` in `rule`. */
export const wheresIn = (rule: Rule): (Rule & { kind: 'where' })[] =>
  'rules' in rule ? rule.rules.flatMap(wheresIn) : rule.kind === 'length' || rule.kind === 'named' ? wheresIn(rule.rule) : rule.kind === 'where' ? [rule, ...wheresIn(rule.rule)] : []

/** Every `differ` in `rule`. */
export const differsIn = (rule: Rule): Differ[] => ('rules' in rule ? rule.rules.flatMap(differsIn) : rule.kind === 'named' || rule.kind === 'where' ? differsIn(rule.rule) : rule.kind === 'differ' ? [rule] : [])

/** Every variable in some calculations, each time it's there. */
export const variablesIn = (c: Calc): Variable[] => (typeof c === 'number' ? [] : 'var' in c ? [c] : [...variablesIn(c.l), ...variablesIn(c.r)])
const varsOfRule = (rule: Rule): Variable[] => calcsIn(rule).flatMap(variablesIn)

/** What each variable has to be, wherever it is. */
export function fitsOf(vars: Variable[]): Map<string, ValuePattern> {
  const out = new Map<string, ValuePattern>()
  for (const v of vars) out.set(v.var, out.has(v.var) ? and(out.get(v.var)!, v.fits) : v.fits)
  return out
}

// ---- every value that fits --------------------------------------------------------

/** What fits can't be written as spans: `name` is the variable that leaves endless gaps. */
export class Endless extends Error {
  constructor(readonly variable: string) {
    super(`what fits can't be worked out for every ${variable}`)
  }
}

// How many values of a variable are tried one by one, when nothing quicker works
const TRIED = 1000

/** Every value that fits `rule`, for some value of each variable in it. Throws an `Endless` if that can't be worked out. */
export function patternOf(rule: Rule, values: Values = {}, tries = TRIED): ValuePattern {
  try {
    return new ValuePattern('', joined(alternatives(rule, values).flatMap((alt) => partsOf(alt, values))))
  } catch (e) {
    if (!(e instanceof Endless)) throw e
    const fits = fitsOf(varsOfRule(rule)).get(e.variable)!
    if (fits.size > tries) throw e
    return new ValuePattern('', joined(fits.all().flatMap((v) => patternOf(rule, { ...values, [e.variable]: v }, Math.floor(tries / fits.size)).parts)))
  }
}

// what the unknown `name` is when `l` and `r` are the same. Or whether they are, when it doesn't matter
function whenSame(l: string | Calc, r: string | Calc, name: string | undefined, values: Values): string | boolean {
  const isIt = (v: string | Calc) => typeof v === 'object' && 'var' in v && v.var === name
  const textIn = (v: string | Calc) => (typeof v === 'string' ? v : unknownIn(v, values).length ? undefined : textOf(v, values))
  const [a, b] = [textIn(l), textIn(r)]
  if (a !== undefined && b !== undefined) return a === b
  if (isIt(l) && b !== undefined) return b
  if (isIt(r) && a !== undefined) return a
  // worked backwards, which takes numbers
  const [c, d] = [l, r].map((v) => (typeof v === 'string' ? numberIn(v) : v))
  if (c === undefined || d === undefined) return false
  const { times, plus } = line({ op: '-', l: c, r: d }, name!, values)
  return times === 0 ? plus === 0 : String(-plus / times + 0)
}

// a limit of the value, or of its length
type Bound = { of: 'value' | 'length'; side: 'min' | 'max'; calc: Calc }
// one side of every `|`: all of these have to be true
type Alternative = { fits: ValuePattern[]; lengths: ValuePattern[]; bounds: Bound[]; same: Variable[]; wheres: (Rule & { kind: 'where' })[]; differs: Differ[] }
const NOTHING: Alternative = { fits: [], lengths: [], bounds: [], same: [], wheres: [], differs: [] }

function alternatives(rule: Rule, values: Values, of: Bound['of'] = 'value'): Alternative[] {
  const fits = (p: ValuePattern) => (of === 'value' ? { fits: [p] } : { lengths: [p] })
  switch (rule.kind) {
    case 'or':
      return rule.rules.flatMap((r) => alternatives(r, values, of))
    case 'and':
      return rule.rules.map((r) => alternatives(r, values, of)).reduce(
        (as, bs) => as.flatMap((a) => bs.map((b) => ({ fits: [...a.fits, ...b.fits], lengths: [...a.lengths, ...b.lengths], bounds: [...a.bounds, ...b.bounds], same: [...a.same, ...b.same], wheres: [...a.wheres, ...b.wheres], differs: [...a.differs, ...b.differs] }))),
        [NOTHING],
      )
    case 'pattern':
      return [{ ...NOTHING, ...fits(rule.pattern) }]
    case 'length':
      return alternatives(rule.rule, values, 'length').map((alt) => ({ ...alt, fits: [...alt.fits, rule.base] }))
    case 'limit':
      return [{ ...NOTHING, ...fits(nat), bounds: (['min', 'max'] as const).flatMap((side) => (rule[side] === undefined ? [] : [{ of, side, calc: rule[side] }])) }]
    case 'exactly': {
      if (!unknownIn(rule.calc, values).length) return [{ ...NOTHING, ...fits(only(textOf(rule.calc, values), '')) }]
      return [{ ...NOTHING, ...fits(nat), bounds: [{ of, side: 'min', calc: rule.calc }, { of, side: 'max', calc: rule.calc }] }]
    }
    case 'same':
      if (of === 'length') return alternatives({ kind: 'exactly', calc: rule.as }, values, of)
      return values[rule.as.var] !== undefined ? [{ ...NOTHING, ...fits(only(values[rule.as.var] as string, '')) }] : [{ ...NOTHING, same: [rule.as] }]
    case 'where':
      return [{ ...NOTHING, wheres: [rule] }]
    case 'differ':
      return [{ ...NOTHING, differs: [rule] }]
    case 'named':
      return alternatives({ kind: 'and', rules: [{ kind: 'same', as: rule.as }, rule.rule] }, values, of)
  }
}

// the unknown to ask about: not the value itself, if there's another
const toGive = (names: string[]) => names.find((name) => !name.endsWith('.value')) ?? names[0]

function partsOf({ fits, lengths, bounds, same, wheres, differs }: Alternative, values: Values): Part[] {
  // what each unknown can be, once every `where` is counted
  const start = fitsOf([...bounds.flatMap((b) => variablesIn(b.calc)), ...same, ...[...wheres, ...differs].flatMap(varsOfRule)].filter((v) => values[v.var] === undefined))
  let ways: Ways = [start]
  if ([...start.values()].some((p) => !p.parts.length)) return []
  for (const { value, rule } of wheres) {
    const inRule = varsOfRule(rule).map((v) => v.var).filter((name) => values[name] === undefined)
    const unknown = unknownIn(value, values)
    if (rule.kind === 'pattern' && unknown.length && always(value, rule.pattern, start, values)) continue
    if (unknown.length > 1 || (unknown.length && inRule.length) || new Set(inRule).size > 1 || (unknown.length && power(value, unknown[0]) > 1)) throw new Endless(toGive([...unknown, ...inRule]))
    ways = both(ways, unknown.length ? fitting(value, patternOf(rule, values), values) : waysFor(rule, textOf(value, values), values))
  }
  for (const { l, r } of differs) {
    const unknown = [...new Set([l, r].flatMap((v) => (typeof v === 'string' ? [] : unknownIn(v, values))))]
    if (unknown.length > 1 || (unknown.length && [l, r].some((v) => typeof v !== 'string' && power(v, unknown[0]) > 1))) throw new Endless(toGive(unknown))
    const same = whenSame(l, r, unknown[0], values)
    if (same === true) return []
    if (same !== false) ways = ways.map((way) => new Map(way).set(unknown[0], except(way.get(unknown[0])!, same))).filter((way) => way.get(unknown[0])!.parts.length)
  }
  return ways.flatMap((way) => {
    const all = [...fits]
    const limits = [...bounds]
    for (const { var: name } of same) {
      const isLimit = limits.some((b) => unknownIn(b.calc, values).includes(name))
      if (!isLimit && same.filter((v) => v.var === name).length === 1) all.push(way.get(name)!)
      else if (way.get(name)!.parts.every(isNat)) limits.push({ of: 'value', side: 'min', calc: { var: name, fits: nat } }, { of: 'value', side: 'max', calc: { var: name, fits: nat } })
      else throw new Endless(name)
    }
    const names = [...new Set(limits.flatMap((b) => unknownIn(b.calc, values)))]
    // each way of taking one part for each unknown: a single value, or a span
    const spans = names.reduce<Map<string, Part>[]>((ways, name) => ways.flatMap((w) => way.get(name)!.parts.map((part) => new Map([...w, [name, part]]))), [new Map()])
    return spans.flatMap((parts) => {
      const known = { ...values }
      for (const [name, part] of parts) if (part.size === 1) known[name] = part.all()[0]
      const left = [...parts].filter(([, part]) => part.size !== 1)
      const settled = left.reduce((bounds, [name, part]) => widest(bounds, name, part, known), limits)
      const span = (of: Bound['of']) => {
        const ends = (side: Bound['side']) => settled.filter((b) => b.of === of && b.side === side).map((b) => resultOf(b.calc, known))
        return limits.some((b) => b.of === of) ? [new ValuePattern('', natPart({ lo: Math.max(0, ...ends('min')), hi: Math.min(Infinity, ...ends('max')) }))] : []
      }
      const length = [...lengths, ...span('length')]
      const found = [...all, ...span('value'), ...(length.length ? [withLength(text, length.reduce((a, b) => and(a, b)))] : [])]
      return found.reduce((a, b) => and(a, b), ANYTHING).parts
    })
  })
}

// whether `c` fits `p` whatever its unknowns are, so it says nothing about them
function always(c: Calc, p: ValuePattern, fits: Map<string, ValuePattern>, values: Values): boolean {
  const spanOf = (c: Calc): Span | undefined => {
    if (typeof c === 'number') return { lo: c, hi: c }
    if ('var' in c) {
      if (values[c.var] !== undefined) return { lo: Number(values[c.var]), hi: Number(values[c.var]) }
      const parts = fits.get(c.var)!.parts
      const ends = parts.map((part) => (part.kind === 'nat' ? part.span : { lo: Number(part.kind === 'one' ? part.text : NaN), hi: Number(part.kind === 'one' ? part.text : NaN) }))
      return { lo: Math.min(...ends.map((s) => s.lo)), hi: Math.max(...ends.map((s) => s.hi)) }
    }
    const [l, r] = [spanOf(c.l), spanOf(c.r)]
    if (!l || !r) return undefined
    if (c.op === '+') return { lo: l.lo + r.lo, hi: l.hi + r.hi }
    if (c.op === '-') return { lo: l.lo - r.hi, hi: l.hi - r.lo }
    return l.lo > 0 && r.lo > 0 ? { lo: l.lo * r.lo, hi: l.hi * r.hi } : l.lo >= 0 && r.lo >= 0 ? { lo: 0, hi: Infinity } : undefined
  }
  const span = spanOf(c)
  return span !== undefined && p.parts.some((part) => part.kind === 'nat' && part.span.lo <= span.lo && part.span.hi >= span.hi)
}
// (made up by nothing: whatever it's joined with says how)
const ANYTHING = text
const isNat = (part: Part) => part.kind === 'nat' || (part.kind === 'one' && nat.matches(part.text))

// `bounds` without the variable `name`, which can be anything in `part`: as wide as they can be for some value of it
function widest(bounds: Bound[], name: string, part: Part, values: Values): Bound[] {
  const mine = bounds.filter((b) => unknownIn(b.calc, values).includes(name))
  const others = bounds.filter((b) => !mine.includes(b))
  if (!mine.length) return bounds
  if (part.kind !== 'nat' || mine.some((b) => power(b.calc, name) > 1)) throw new Endless(name)
  const { lo, hi } = part.span
  // with the variable at one end of its span. Without an end, there's no limit
  const at = (b: Bound, end: number, times: number): Bound[] => (times === 0 || end !== Infinity ? [{ ...b, calc: replaced(b.calc, name, times === 0 ? lo : end) }] : [])
  if (mine.length === 1) {
    const [b] = mine
    const others1 = unknownIn(b.calc, values).filter((n) => n !== name)
    // (with another unknown in it, its direction could depend on that one)
    const { times } = line(b.calc, name, { ...values, ...Object.fromEntries(others1.map((n) => [n, 1])) })
    if (others1.length && line(b.calc, name, { ...values, ...Object.fromEntries(others1.map((n) => [n, 2])) }).times !== times) throw new Endless(name)
    return [...others, ...at(b, (b.side === 'max') === times > 0 ? hi : lo, times)]
  }
  const min = mine.find((b) => b.side === 'min')
  const max = mine.find((b) => b.side === 'max')
  if (mine.length > 2 || !min || !max || min.of !== max.of || mine.some((b) => unknownIn(b.calc, values).length > 1)) throw new Endless(name)
  const [l, h] = [line(min.calc, name, values), line(max.calc, name, values)]
  const ends = (end: number) => [...others, ...at(min, end, l.times), ...at(max, end, h.times)]
  // each span is inside the next one, or the one before
  if (l.times <= 0 && h.times >= 0) return ends(hi)
  if (l.times >= 0 && h.times <= 0) return ends(lo)
  // they move along: that's one span only if none is empty, and there's no gap before the next
  const never = (times: number, plus: number, last: number) => times * lo + plus >= 0 && (last === Infinity ? times >= 0 : times * last + plus >= 0)
  const full = never(h.times - l.times, h.plus - l.plus, hi)
  const joins = l.times > 0 ? never(h.times - l.times, h.plus + 1 - l.plus - l.times, hi - 1) : never(h.times - l.times, h.plus + h.times + 1 - l.plus, hi - 1)
  if (!full || !joins) throw new Endless(name)
  return [...others, ...at(min, l.times > 0 ? lo : hi, l.times), ...at(max, h.times > 0 ? hi : lo, h.times)]
}

const replaced = (c: Calc, name: string, n: number): Calc =>
  typeof c === 'number' ? c : 'var' in c ? (c.var === name ? n : c) : { ...c, l: replaced(c.l, name, n), r: replaced(c.r, name, n) }

// the same parts, with spans of nats that touch made into one
function joined(parts: Part[]): Part[] {
  const isPlain = (p: Part): p is Part & { kind: 'nat' } => p.kind === 'nat' && p.digits.lo <= 1 && p.digits.hi === Infinity
  const spans = parts.filter(isPlain).map((p) => p.span).sort((a, b) => a.lo - b.lo)
  const out: { lo: number; hi: number }[] = []
  for (const s of spans) {
    const last = out.at(-1)
    if (last && s.lo <= last.hi + 1) last.hi = Math.max(last.hi, s.hi)
    else out.push({ ...s })
  }
  const nats = out.flatMap((s) => natPart(s))
  const others = parts.filter((p) => !isPlain(p))
  return [...nats, ...others.filter((p, i) => p.kind !== 'one' || !(nats.some((n) => n.fits(p.text)) || others.findIndex((q) => q.kind === 'one' && q.text === p.text) < i))]
}
