// Runs the syntax cases in spec/syntax/, the reference for the syntax and its AST (see CLAUDE.md).

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import fc from 'fast-check'
import { parseAs, type Cond, type Decl, type Expr, type Len, type Matches, type Source, type Stmt, type TextNode } from '../src/lang/parser.ts'
import { tryLaw, type Law } from './holes.ts'
import * as behaviour from './syntax/behaviour.ts'
import * as binds from './syntax/binds.ts'
import * as conditions from './syntax/conditions.ts'
import * as invariant from './syntax/invariant.ts'
import * as joins from './syntax/joins.ts'
import * as laws from './syntax/laws.ts'
import * as definitions from './syntax/pattern_definitions.ts'
import * as elements from './syntax/element_patterns.ts'
import { RESERVED, type Case, type Pair } from './syntax/syntax.ts'
import * as valuePatterns from './syntax/value_patterns.ts'
import * as values from './syntax/values.ts'

type What = Parameters<typeof parseAs>[0]

// an AST without the lines it was on
const withoutLines = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(withoutLines)
  : typeof x === 'object' && x !== null ? Object.fromEntries(Object.entries(x).filter(([key]) => key !== 'line').map(([key, v]) => [key, withoutLines(v)]))
  : x

const same = (what: What, { in: src, out }: Pair) => assert.deepEqual(withoutLines(parseAs(what, src)), out)

// every case, for the checks over all of them
const every: { what: What; c: Case }[] = []

const parses = (what: What, cases: Record<string, Case>) => {
  for (const c of Object.values(cases)) every.push({ what, c })
  for (const [name, c] of Object.entries(cases))
    test(name, () => fc.assert(fc.property(c, (pair) => same(what, pair)), { includeErrorInReport: true }))
}

const fails = (what: What, mistakes: Record<string, string>) => {
  for (const [src, message] of Object.entries(mistakes)) test(`mistake: ${src}`, () => assert.throws(() => parseAs(what, src), { message }))
}

describe('values', () => {
  const { id, whole, decimal, string, escapes, yes, no } = values
  const { plus, minus, times, negative, parens, parensInside } = values
  parses('value', { id, whole, decimal, string, escapes, yes, no })
  parses('value', { plus, minus, times, negative, parens, parensInside })
  for (const [name, pair] of Object.entries(values.order)) test(`${name}: ${pair.in}`, () => same('value', pair))
  fails('value', values.mistakes)
})

// they have no meaning on their own, so each is tried with what it can join
describe('| and &', () => {
  const { or, and, orSeveral, andSeveral, andThenOr, orThenAnd, brackets, orInBrackets, orApart, andApart } = joins
  const joining = (it: Case) => {
    const two = { a: it, b: it }
    const three = { ...two, c: it }
    return {
      ...{ or: or.where(two), and: and.where(two), orSeveral: orSeveral.where(three), andSeveral: andSeveral.where(three), andThenOr: andThenOr.where(three), orThenAnd: orThenAnd.where(three) },
      ...{ brackets: brackets.where({ a: it }), orInBrackets: orInBrackets.where(three), orApart: orApart.where(three), andApart: andApart.where(three) },
    }
  }
  describe('of values', () => parses('valuePattern', joining(valuePatterns.single)))
  describe('of elements', () => parses('pattern', joining(elements.single)))
  describe('of elements, with a for', () => parses('pattern', joining(elements.comprehension)))
  test('not filled in', () => assert.throws(() => fc.sample(joins.joined, 1), /a hole is `unknown`: fill it in with `where`/))
})

describe('value patterns', () => {
  const { literal, builtin, call, callBuiltin, valuePattern } = valuePatterns
  parses('valuePattern', { literal, builtin, call, callBuiltin, valuePattern })
  fails('valuePattern', valuePatterns.mistakes)
})

describe('binds', () => {
  parses('bind', { bind: binds.bind })
  fails('bind', binds.mistakes)
})

describe('literals', () => {
  const { anyTag, tagged, closed, attrPresent, attrString, attrPattern, attrSeveral } = elements
  const { textChild, literalChild, childInBraces, severalChildren, layout, textLayout } = elements
  parses('pattern', { anyTag, tagged, closed, attrPresent, attrString, attrPattern, attrSeveral })
  parses('pattern', { textChild, literalChild, childInBraces, severalChildren, layout, textLayout })
  fails('pattern', elements.literalMistakes)
})

describe('calls, &, | and for', () => {
  const { comprehension, forChild, pattern } = elements
  parses('pattern', { call: valuePatterns.call, pattern })
  parses('pattern', { comprehension, forChild })
  fails('pattern', elements.joinMistakes)
})

describe('conditions', () => {
  const { equal, different, some, none, len, lens, comprehensionWhere, forElements, forValues, matches, matchesBuiltin } = conditions
  parses('condition', { matches, matchesBuiltin })
  parses('condition', { equal, different, some, none, len, lens })
  parses('pattern', { comprehensionWhere })
  // no pattern on its own, so it's tried in a condition
  parses('condition', { forElements: some.where({ pattern: forElements }), forValues: some.where({ pattern: forValues }) })
  fails('condition', conditions.mistakes)
})

describe('pattern definitions', () => {
  const { definition, definitionConstant, definitionEmpty, definitionSeveral, patternWhere, patternWhereSeveral } = definitions
  parses('definition', { definition, definitionConstant, definitionEmpty, definitionSeveral, patternWhere, patternWhereSeveral })
  fails('definition', definitions.mistakes)
  fails('definition', definitions.whereMistakes)
})

describe('statements that only check', () => {
  const { assert, assertAnd, forElements, forValues, within, withinEmpty, match, matchElse, matchElseEmpty, matchEmpty, nested } = invariant
  parses('statement', { assert, assertAnd, forElements, forValues, within, withinEmpty, match, matchElse, matchElseEmpty, matchEmpty, nested })
  fails('statement', invariant.statementMistakes)
})

describe('invariants', () => {
  parses('definition', { invariant: invariant.invariant, invariantWhere: invariant.invariantWhere, invariantEmpty: invariant.invariantEmpty })
  fails('definition', invariant.mistakes)
})

describe('actions, snapshots and behaviour calls', () => {
  const { click, rightClick, hover, drag, typeText, keypress, snapshot, steps } = behaviour
  parses('statement', { click, rightClick, hover, drag, typeText, keypress, snapshot, steps })
  parses('statement', { call: valuePatterns.call })
  fails('statement', behaviour.statementMistakes)
})

describe('behaviours', () => {
  parses('definition', { behaviour: behaviour.behaviour, behaviourWhere: behaviour.behaviourWhere, behaviourEmpty: behaviour.behaviourEmpty })
  fails('definition', behaviour.mistakes)
})

// ---- over everything --------------------------------------------------------

type Kind = Extract<Expr | TextNode | Source | Matches | Len | Cond | Stmt | Decl, { kind: string }>['kind']

// Every kind of node. A new one has to be added here to typecheck, and then it needs a case.
const KINDS: Record<Kind, 'has a case' | 'no case'> = {
  // names
  id: 'has a case',
  // values
  num: 'has a case',
  str: 'has a case',
  bool: 'has a case',
  binary: 'has a case',
  neg: 'has a case',
  // patterns
  html_pattern: 'has a case',
  text_node: 'has a case',
  call: 'has a case',
  and: 'has a case',
  or: 'has a case',
  comp: 'has a case',
  all: 'has a case',
  // conditions
  some: 'has a case',
  none: 'has a case',
  compare: 'has a case',
  len: 'has a case',
  // statements
  assert: 'has a case',
  for: 'has a case',
  within: 'has a case',
  match: 'has a case',
  click: 'has a case',
  right_click: 'has a case',
  hover: 'has a case',
  drag: 'has a case',
  type: 'has a case',
  keypress: 'has a case',
  snapshot: 'has a case',
  // definitions
  pattern_definition: 'has a case',
  invariant_definition: 'has a case',
  behaviour_definition: 'has a case',
}

const kindsIn = (x: unknown): string[] =>
  typeof x !== 'object' || x === null ? []
  : [...('kind' in x ? [x.kind as string] : []), ...Object.values(x).flatMap(kindsIn)]

describe('reserved words', () => {
  for (const word of RESERVED)
    test(word, () => {
      const message = `\`${word}\` is a reserved word: it can't be used as a name`
      assert.throws(() => parseAs('definition', `pattern ${word} is <any />`), { message: `1:9: ${message}` })
      assert.throws(() => parseAs('definition', `behaviour b(${word}: nat) {}`), { message: `1:13: ${message}` })
    })
})

describe('over everything', () => {
  test('each kind of node has a case', () => {
    const found = new Set(every.flatMap(({ c }) => fc.sample(c, 5).flatMap((pair) => kindsIn(pair.out))))
    assert.deepEqual([...found].sort(), Object.keys(KINDS).filter((kind) => KINDS[kind as Kind] === 'has a case').sort())
  })
})

describe('laws', () => {
  for (const law of Object.values<Law<any>>(laws)) test(law.says, () => tryLaw(law, undefined))
})
