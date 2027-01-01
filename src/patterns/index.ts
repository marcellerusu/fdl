// Patterns about values: what goes after a colon. test/patterns/ is the reference for what they mean.

import { parseAs, type Bind, type Expr } from '../lang/parser.ts'
import { bool } from './bool.ts'
import { only, or } from './join.ts'
import { nat } from './nat.ts'
import type { ValuePattern } from './pattern.ts'
import { rawstring, text } from './text.ts'

export { and, or, only } from './join.ts'
export { ValuePattern } from './pattern.ts'

export const builtins: ReadonlyMap<string, ValuePattern> = new Map([nat, bool, text, rawstring].map((p) => [p.src, p]))

/** The pattern a piece of syntax stands for. `named`: what a name that isn't built in refers to, or `State.open`. */
export function build(e: Expr, named: (e: Expr) => ValuePattern): ValuePattern {
  if (e.kind === 'or') return or(e.parts.map((part) => build(part, named)))
  if (e.kind === 'num' || e.kind === 'bool') return only(String(e.v), String(e.v))
  if (e.kind === 'str') return only(e.v, JSON.stringify(e.v))
  return (e.kind === 'id' && builtins.get(e.id)) || named(e)
}

/** The pattern written as `src`, for the tests to look at it on its own. */
export const valuePattern = (src: string): ValuePattern =>
  build((parseAs('bind', `x: ${src}`) as Bind).pattern, () => {
    throw new Error(`only built-in patterns have a name here: ${src}`)
  })
