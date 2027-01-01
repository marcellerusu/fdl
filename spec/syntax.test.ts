// Runs the syntax cases in spec/syntax/, the reference for the syntax and its AST (see CLAUDE.md).

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import vm from 'node:vm'
import fc from 'fast-check'
import { FdlSyntaxError } from '../src/lang/lexer.ts'
import { parseAs, type Cond, type Decl, type Expr, type Len, type Matches, type Source, type Stmt, type TextNode } from '../src/lang/parser.ts'
import * as behaviour from './syntax/behaviour.ts'
import * as binds from './syntax/binds.ts'
import * as conditions from './syntax/conditions.ts'
import * as invariant from './syntax/invariant.ts'
import * as patterns from './syntax/patterns.ts'
import { RESERVED, type Case, type Pair } from './syntax/syntax.ts'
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
  const { plus, minus, times, negative, pair, triple, parens, parensInside } = values
  parses('value', { id, whole, decimal, string, escapes, yes, no })
  parses('value', { plus, minus, times, negative, pair, triple, parens, parensInside })
  for (const [name, pair] of Object.entries(values.order)) test(`${name}: ${pair.in}`, () => same('value', pair))
  fails('value', values.mistakes)
})

describe('binds', () => {
  const { builtin, named, oneValue, orValues, orBuiltin, limits, limitsNone, limitNegative, limitComputed, limitPattern, limitOr, orLimits, andValues, andLimits, bracketed } = binds
  parses('bind', { builtin, named, oneValue, orValues, orBuiltin, limits, limitsNone, limitNegative, limitComputed, limitPattern, limitOr, orLimits, andValues, andLimits, bracketed })
  for (const [name, pair] of Object.entries(binds.order)) test(`${name}: ${pair.in}`, () => same('bind', pair))
  fails('bind', binds.mistakes)
})

describe('literals', () => {
  const { anyTag, tagged, closed, attrPresent, attrString, attrValue, attrPattern, attrCall, attrJoined, attrSeveral } = patterns
  const { textChild, stringChild, idChild, literalChild, literalInBraces, severalChildren, layout } = patterns
  parses('pattern', { anyTag, tagged, closed, attrPresent, attrString, attrValue, attrPattern, attrCall, attrJoined, attrSeveral })
  parses('pattern', { textChild, stringChild, idChild, literalChild, literalInBraces, severalChildren, layout })
  fails('pattern', patterns.literalMistakes)
})

describe('calls, &, | and for', () => {
  const { callEmpty, callLabel, callNoLabel, callSeveral, callOr, callBuiltin, callLimits, callOrLimits, callAnd, callAndOr, and, or, andParens, orParens, joinedChild } = patterns
  const { forAll, forName, forParens, forInside } = patterns
  parses('pattern', { callEmpty, callLabel, callNoLabel, callSeveral, callOr, callBuiltin, callLimits, callOrLimits, callAnd, callAndOr, and, or, andParens, orParens, joinedChild })
  parses('pattern', { forAll, forName, forParens, forInside })
  for (const [name, pair] of Object.entries(patterns.order)) test(`${name}: ${pair.in}`, () => same('pattern', pair))
  fails('pattern', patterns.joinMistakes)
})

describe('conditions', () => {
  const { equal, different, some, none, len, lens, someFor, noneFor, lenFor, someWhere, someValues, lenValues, matches, matchesBuiltin } = conditions
  parses('condition', { matches, matchesBuiltin })
  parses('condition', { equal, different, some, none, len, lens, someFor, noneFor, lenFor, someWhere, someValues, lenValues })
  fails('condition', conditions.mistakes)
})

describe('pattern definitions', () => {
  const { definition, definitionConstant, definitionEmpty, definitionSeveral } = patterns
  const { definitionValue, definitionValues, definitionBuiltin, definitionLimits, definitionNames } = patterns
  parses('definition', { definition, definitionConstant, definitionEmpty, definitionSeveral })
  parses('definition', { definitionValue, definitionValues, definitionBuiltin, definitionLimits, definitionNames })
  fails('definition', patterns.mistakes)
  const { patternWhere, patternWhereSeveral, patternWhereTuple, patternWhereValue, patternValueFirst, patternWhereTwice } = conditions
  parses('definition', { patternWhere, patternWhereSeveral, patternWhereTuple, patternWhereValue, patternValueFirst, patternWhereTwice })
  fails('definition', conditions.patternWhereMistakes)
})

describe('statements that only check', () => {
  const { assert, assertAnd, forEach, forWhere, forEmpty, forValues, within, withinEmpty, match, matchElse, matchElseEmpty, matchPatterns, matchEmpty, nested } = invariant
  parses('statement', { assert, assertAnd, forEach, forWhere, forEmpty, forValues, within, withinEmpty, match, matchElse, matchElseEmpty, matchPatterns, matchEmpty, nested })
  fails('statement', invariant.statementMistakes)
})

describe('invariants', () => {
  parses('definition', { invariant: invariant.invariant, invariantWhere: invariant.invariantWhere, invariantEmpty: invariant.invariantEmpty })
  fails('definition', invariant.mistakes)
})

describe('actions, snapshots and behaviour calls', () => {
  const { click, rightClick, hover, drag, typeText, keypress, snapshot, steps } = behaviour
  const { callEmpty, callLabel, callNoLabel, callSeveral, callOr, callBuiltin, callLimits, callOrLimits, callAnd, callAndOr } = patterns
  parses('statement', { click, rightClick, hover, drag, typeText, keypress, snapshot, steps })
  parses('statement', { callEmpty, callLabel, callNoLabel, callSeveral, callOr, callBuiltin, callLimits, callOrLimits, callAnd, callAndOr })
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
  tuple: 'has a case',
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

  test('broken input gives an AST, or an error with a position in the text', () => {
    const source = fc.oneof(...every.map(({ what, c }) => c.map((pair) => ({ what, src: pair.in }))))
    const broken = fc
      .tuple(source, fc.array(fc.tuple(fc.constantFrom('delete', 'double', 'swap', 'cut'), fc.nat(), fc.nat()), { minLength: 1, maxLength: 3 }))
      .map(([{ what, src }, breaks]) => ({ what, src: breaks.reduce((src, [how, at, other]) => breakIt(src, how, at, other), src) }))
    const check = ({ what, src }: { what: What; src: string }) => {
      try {
        inTime(() => parseAs(what, src), 1000)
      } catch (e) {
        if (!(e instanceof FdlSyntaxError)) throw e
        const line = src.split('\n')[e.line - 1]
        assert.ok(line !== undefined && e.col >= 1 && e.col <= line.length + 1, `${e.message}: not in the text`)
      }
    }
    fc.assert(fc.property(broken, check), { numRuns: Number(process.env.BROKEN_RUNS ?? 1000), includeErrorInReport: true })
  })
})
