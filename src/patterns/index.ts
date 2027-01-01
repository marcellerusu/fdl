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

/** What's given to a built-in pattern, by name: whole numbers, each for one of its `binds`. */
function given({ name, args }: Call, binds: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const { label, value } of args) {
    if (label === null) throw new Error(`\`${name}\`: this needs a label, e.g. nat(max: 3)`)
    if (!binds.includes(label)) throw new Error(`\`${name}\` has no \`${label}\`${binds.length ? `: it has ${binds.map((b) => `\`${b}\``).join(' and ')}` : ''}`)
    if (label in out) throw new Error(`\`${name}\`: \`${label}\` is given twice`)
    const n = value.kind === 'num' ? value.v : value.kind === 'neg' && value.e.kind === 'num' ? -value.e.v : undefined
    if (n === undefined || !Number.isInteger(n)) {
      const got = n ?? (value.kind === 'str' ? JSON.stringify(value.v) : value.kind === 'bool' ? value.v : value.kind === 'id' ? `\`${value.id}\`` : 'something else')
      throw new Error(`\`${name}\`: \`${label}\` is a whole number, got ${got}`)
    }
    out[label] = n
  }
  return out
}

/**
 * The pattern a piece of syntax stands for. `named`: what a name that isn't built in refers to, or `State.open`.
 * Throws an error that says what's wrong with it, if something is.
 */
export function build(e: Expr, named: (e: Expr) => ValuePattern): ValuePattern {
  if (e.kind === 'or') return or(e.parts.map((part) => build(part, named)))
  if (e.kind === 'num' || e.kind === 'bool') return only(String(e.v), String(e.v))
  if (e.kind === 'str') return only(e.v, JSON.stringify(e.v))
  if (e.kind === 'call' && builtins.has(e.name)) {
    if (e.name === 'nat') return natWithin(given(e, ['min', 'max']))
    given(e, [])
    return builtins.get(e.name)!
  }
  return (e.kind === 'id' && builtins.get(e.id)) || named(e)
}

/** The pattern written as `src`, for the tests to look at it on its own. */
export const valuePattern = (src: string): ValuePattern =>
  build((parseAs('bind', `x: ${src}`) as Bind).pattern, () => {
    throw new Error(`only built-in patterns have a name here: ${src}`)
  })
