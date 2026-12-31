// Runs the syntax cases in test/syntax/, the reference for the AST (see SYNTAX_TESTS.md).

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import fc from 'fast-check'
import { parseAs } from '../src/lang/parser.ts'
import * as behaviour from './syntax/behaviour.ts'
import * as conditions from './syntax/conditions.ts'
import * as invariant from './syntax/invariant.ts'
import * as patterns from './syntax/patterns.ts'
import type { Case, Pair } from './syntax/syntax.ts'
import * as types from './syntax/types.ts'
import * as values from './syntax/values.ts'

type What = Parameters<typeof parseAs>[0]

// an AST without the lines it was on
const withoutLines = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(withoutLines)
  : typeof x === 'object' && x !== null ? Object.fromEntries(Object.entries(x).filter(([key]) => key !== 'line').map(([key, v]) => [key, withoutLines(v)]))
  : x

const same = (what: What, { in: src, out }: Pair) => assert.deepEqual(withoutLines(parseAs(what, src)), out)

const parses = (what: What, cases: Record<string, Case>) => {
  for (const [name, c] of Object.entries(cases))
    test(name, () => fc.assert(fc.property(c, (pair) => same(what, pair)), { includeErrorInReport: true }))
}

const fails = (what: What, mistakes: Record<string, string>) => {
  for (const [src, message] of Object.entries(mistakes)) test(`mistake: ${src}`, () => assert.throws(() => parseAs(what, src), { message }))
}

describe('types', () => parses('type', { builtin: types.builtin, userDefined: types.userDefined }))

describe('enum definitions', () => {
  parses('definition', { enumDefinition: types.enumDefinition, enumTrailingComma: types.enumTrailingComma })
  fails('definition', types.mistakes)
})

describe('values', () => {
  const { id, whole, decimal, string, escapes, yes, no, any, enumCase, enumCaseShort } = values
  const { plus, minus, times, negative, pair, triple, parens, parensInside } = values
  parses('value', { id, whole, decimal, string, escapes, yes, no, any, enumCase, enumCaseShort })
  parses('value', { plus, minus, times, negative, pair, triple, parens, parensInside })
  for (const [name, pair] of Object.entries(values.order)) test(`${name}: ${pair.in}`, () => same('value', pair))
  fails('value', values.mistakes)
})

describe('literals', () => {
  const { anyTag, tagged, closed, attrPresent, attrString, attrValue, attrSeveral } = patterns
  const { textChild, stringChild, idChild, literalChild, literalInBraces, severalChildren, layout } = patterns
  parses('pattern', { anyTag, tagged, closed, attrPresent, attrString, attrValue, attrSeveral })
  parses('pattern', { textChild, stringChild, idChild, literalChild, literalInBraces, severalChildren, layout })
  fails('pattern', patterns.literalMistakes)
})

describe('calls, &, | and for', () => {
  const { callEmpty, callLabel, callNoLabel, callSeveral, callOr, and, or, andParens, orParens, joinedChild } = patterns
  const { forAll, forName, forParens, forInside } = patterns
  parses('pattern', { callEmpty, callLabel, callNoLabel, callSeveral, callOr, and, or, andParens, orParens, joinedChild })
  parses('pattern', { forAll, forName, forParens, forInside })
  for (const [name, pair] of Object.entries(patterns.order)) test(`${name}: ${pair.in}`, () => same('pattern', pair))
  fails('pattern', patterns.joinMistakes)
})

describe('conditions', () => {
  const { equal, different, some, none, len, lens, someFor, noneFor, lenFor, someWhere } = conditions
  parses('condition', { equal, different, some, none, len, lens, someFor, noneFor, lenFor, someWhere })
  fails('condition', conditions.mistakes)
})

describe('pattern definitions', () => {
  const { definition, definitionConstant, definitionEmpty, definitionSeveral } = patterns
  parses('definition', { definition, definitionConstant, definitionEmpty, definitionSeveral })
  fails('definition', patterns.mistakes)
})

describe('statements that only check', () => {
  const { assert, assertAnd, forEach, forWhere, forEmpty, within, withinEmpty, match, matchEmpty, nested } = invariant
  parses('statement', { assert, assertAnd, forEach, forWhere, forEmpty, within, withinEmpty, match, matchEmpty, nested })
  fails('statement', invariant.statementMistakes)
})

describe('invariants', () => {
  parses('definition', { invariant: invariant.invariant, invariantWhere: invariant.invariantWhere, invariantEmpty: invariant.invariantEmpty })
  fails('definition', invariant.mistakes)
})

describe('actions, snapshots and behaviour calls', () => {
  const { click, rightClick, hover, drag, typeText, keypress, snapshot, steps } = behaviour
  const { callEmpty, callLabel, callNoLabel, callSeveral, callOr } = patterns
  parses('statement', { click, rightClick, hover, drag, typeText, keypress, snapshot, steps })
  parses('statement', { callEmpty, callLabel, callNoLabel, callSeveral, callOr })
  fails('statement', behaviour.statementMistakes)
})

describe('behaviours', () => {
  parses('definition', { behaviour: behaviour.behaviour, behaviourWhere: behaviour.behaviourWhere, behaviourEmpty: behaviour.behaviourEmpty })
  fails('definition', behaviour.mistakes)
})
