// The binds that a call leaves out. A pattern matches if there's some value for each that makes it fit, so what an element
// says about them is written down as facts, and this finds out if there are values that all of them are true for.

import { isInner } from '../patterns/index.ts'
import { both, calcsIn, differsIn, fitsOf, patternOf, power, textOf, unknownIn, variablesIn, varsOfCalc, waysFor, wheresIn, type Calc, type Rule, type Values, type Ways } from '../patterns/rules.ts'
import type { ValuePattern } from '../patterns/index.ts'

/** `value`: text, or what it's calculated from. */
export type Fact = { value: string | Calc; rule: Rule }

// ---- facts --------------------------------------------------------------------

const calcsOf = ({ value, rule }: Fact): Calc[] => [...(typeof value === 'string' ? [] : [value]), ...calcsIn(rule)]

/** The variables that `facts` are about. */
export const varsOfFacts = (facts: Fact[]): string[] => [...new Set(facts.flatMap(calcsOf).flatMap(varsOfCalc))]

/** The fact that says what a calculation is: `read` is the variable it was read as. */
export const equals = (read: string, fits: ValuePattern, calc: Calc): Fact => ({ value: { var: read, fits }, rule: { kind: 'exactly', calc } })

/** `values`, with those that `facts` settle, or undefined if nothing makes them all true. */
export function settle(facts: Fact[], values: Values): Values | undefined {
  const known = { ...values }
  const fits = fitsOf(facts.flatMap(calcsOf).flatMap(variablesIn))
  for (const [name, p] of fits) if (known[name] !== undefined && !p.matches(known[name] as string)) return undefined
  for (;;) {
    let ways: Ways = [new Map([...fits].filter(([name]) => known[name] === undefined))]
    for (const { value, rule } of facts) {
      const unknown = typeof value === 'string' ? [] : unknownIn(value, known)
      const open = calcsIn(rule).some((c) => unknownIn(c, known).some((name) => !isInner(name)))
      if (!unknown.length) ways = both(ways, waysFor(rule, typeof value === 'string' ? value : textOf(value, known), known))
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

const exactOf = (rule: Rule & { kind: 'exactly' | 'same' }): Calc => (rule.kind === 'same' ? rule.as : rule.calc)

/** What `facts` can't settle: the variables, and the calculation or the comparison that's why. */
export type Unsettled = { names: string[]; calc: Calc; is?: '==' | '!='; than?: string | Calc }
/** The first that's unsettled. `isKnown`: whether a variable's value will be known. */
export function unsettled(facts: Fact[], isKnown: (name: string) => boolean): Unsettled | undefined {
  const settled = new Set<string>()
  const unknown = (c: Calc) => varsOfCalc(c).filter((name) => (isInner(name) || !isKnown(name)) && !settled.has(name))
  // what has to be exactly a value that's known. (One side of a `|` doesn't have to be)
  const exactIn = (rule: Rule, isKnown: boolean): Calc[] => {
    if (rule.kind === 'and') return rule.rules.flatMap((r) => exactIn(r, isKnown))
    if (rule.kind === 'named') return exactIn(rule.rule, isKnown)
    if (rule.kind === 'where') return exactIn(rule.rule, !unknown(rule.value).length)
    return isKnown && (rule.kind === 'exactly' || rule.kind === 'same') ? [exactOf(rule)] : []
  }
  // the names that rules have for a value that's known
  const nameIn = (rule: Rule, isKnown: boolean): string[] =>
    'rules' in rule ? rule.rules.flatMap((r) => nameIn(r, isKnown))
    : rule.kind === 'named' ? [...(isKnown ? [rule.as.var] : []), ...nameIn(rule.rule, isKnown)]
    : rule.kind === 'where' ? nameIn(rule.rule, !unknown(rule.value).length)
    : rule.kind === 'length' ? nameIn(rule.rule, isKnown)
    : []
  const isGiven = (value: Fact['value']) => typeof value === 'string' || !unknown(value).length
  for (let before = -1; before !== settled.size; ) {
    before = settled.size
    for (const { value, rule } of facts) for (const name of nameIn(rule, isGiven(value))) settled.add(name)
    for (const c of facts.flatMap(({ value, rule }) => exactIn(rule, isGiven(value)))) {
      const names = unknown(c)
      if (names.length === 1 && power(c, names[0]) === 1) settled.add(names[0])
    }
  }
  for (const { value, rule } of facts) {
    for (const { l, r } of differsIn(rule)) {
      const names = [...new Set([l, r].flatMap((v) => (typeof v === 'string' ? [] : unknown(v))))]
      if (names.length) return typeof l === 'string' ? { names, calc: r as Calc, is: '!=', than: l } : { names, calc: l, is: '!=', than: r }
    }
    if ((rule.kind === 'exactly' || rule.kind === 'same') && typeof value === 'object' && unknown(value).length && unknown(exactOf(rule)).length)
      return { names: [...new Set([...unknown(value), ...unknown(exactOf(rule))])], calc: value, is: '==', than: exactOf(rule) }
    if (typeof value === 'object' && 'op' in value && unknown(value).length) return { names: unknown(value), calc: value }
    for (const where of wheresIn(rule)) {
      const inRule = calcsIn(where.rule).flatMap(unknown)
      if (unknown(where.value).length && inRule.length) {
        const names = [...new Set([...inRule, ...unknown(where.value)])]
        const outer = names.filter((name) => !isInner(name))
        return { names: outer.length ? outer : names, calc: where.value }
      }
    }
    for (const calc of calcsIn(rule)) {
      const names = unknown(calc)
      if (names.length > 1 || (names.length === 1 && power(calc, names[0]) > 1)) return { names, calc }
    }
  }
}
