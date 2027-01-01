// What holds for any text, whether or not it's syntax.

import assert from 'node:assert/strict'
import vm from 'node:vm'
import fc from 'fast-check'
import { FdlSyntaxError } from '../../src/lang/lexer.ts'
import { parseAs } from '../../src/lang/parser.ts'
import { law } from '../holes.ts'
import * as behaviour from './behaviour.ts'
import { bind } from './binds.ts'
import * as conditions from './conditions.ts'
import * as invariant from './invariant.ts'
import * as patterns from './patterns.ts'
import { oneOf } from './syntax.ts'
import { value } from './values.ts'

type What = Parameters<typeof parseAs>[0]

// every case, by what it's read as
const { click, rightClick, hover, drag, typeText, keypress, snapshot, steps } = behaviour
const { definition, definitionConstant, definitionEmpty, definitionSeveral, definitionValue, definitionValues, definitionBuiltin, definitionLimits, definitionNames } = patterns
const { patternWhere, patternWhereSeveral, patternWhereTuple, patternWhereValue, patternValueFirst, patternWhereTwice } = conditions
const cases = {
  value,
  bind,
  pattern: patterns.pattern,
  condition: conditions.condition,
  statement: oneOf(click, rightClick, hover, drag, typeText, keypress, snapshot, steps, patterns.call, invariant.check),
  definition: oneOf(
    ...[definition, definitionConstant, definitionEmpty, definitionSeveral, definitionValue, definitionValues, definitionBuiltin, definitionLimits, definitionNames],
    ...[patternWhere, patternWhereSeveral, patternWhereTuple, patternWhereValue, patternValueFirst, patternWhereTwice],
    ...[invariant.invariant, invariant.invariantWhere, invariant.invariantEmpty, behaviour.behaviour, behaviour.behaviourWhere, behaviour.behaviourEmpty],
  ),
}

/** `f()`, or an error if it takes longer than `timeout` ms, even in an endless loop. */
const limit = vm.createContext({ f: () => {} })
const inTime = (f: () => unknown, timeout: number) => {
  limit.f = f
  return vm.runInContext('f()', limit, { timeout })
}

/** `src` with a piece of it deleted, doubled or swapped with another, or cut off there. */
const breakIt = (src: string, how: 'delete' | 'double' | 'swap' | 'cut', at: number, other: number) => {
  const pieces = src.match(/\w+|\s+|[^\w\s]/g) ?? []
  if (!pieces.length) return src
  const [i, j] = [at % pieces.length, other % pieces.length]
  if (how === 'delete') pieces.splice(i, 1)
  else if (how === 'double') pieces.splice(i, 0, pieces[i])
  else if (how === 'swap') [pieces[i], pieces[j]] = [pieces[j], pieces[i]]
  else pieces.length = i
  return pieces.join('')
}

const source = fc.oneof(...Object.entries(cases).map(([what, c]) => c.map((pair) => ({ what: what as What, src: pair.in }))))
const breaks = fc.array(fc.tuple(fc.constantFrom('delete', 'double', 'swap', 'cut'), fc.nat(), fc.nat()), { minLength: 1, maxLength: 3 })
const broken = Object.assign(
  fc.tuple(source, breaks).map(([{ what, src }, breaks]) => ({ what, src: breaks.reduce((src, [how, at, other]) => breakIt(src, how, at, other), src) })),
  { examples: fc.constantFrom('click <p /', 'pattern item(x: : nat) is <i />', 'assert <some(p />)', 'within <form /> {') },
)

// ---- mistakes -----------------------------------------------------------------------

export const astOrMistake = law('broken input gives an AST, or an error with a position in the text', { broken }, ({ broken: { what, src } }) => {
  try {
    inTime(() => parseAs(what, src), 1000)
  } catch (e) {
    if (!(e instanceof FdlSyntaxError)) throw e
    const line = src.split('\n')[e.line - 1]
    assert.ok(line !== undefined && e.col >= 1 && e.col <= line.length + 1, `${e.message}: not in the text`)
  }
}, { runs: Number(process.env.BROKEN_RUNS ?? 1000) })
