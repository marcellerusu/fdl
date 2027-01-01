// Runs the cases in spec/engine/, the reference for what a spec does on a page, in a real browser.

import { after, before, describe, test } from 'node:test'
import fc from 'fast-check'
import { openRunner } from '../src/browser.ts'
import * as behaviours from './engine/behaviours.ts'
import { check, type Runner } from './engine/check.ts'
import * as conditions from './engine/conditions.ts'
import * as elements from './engine/elements.ts'
import * as invariants from './engine/invariants.ts'
import * as laws from './engine/laws.ts'
import type { Case } from './engine/runs.ts'
import { tryLaw, type Law } from './holes.ts'

let runner: Runner
before(async () => void (runner = await openRunner()))
after(() => runner.close())

const cases = (cases: Record<string, Case>) => {
  for (const [name, c] of Object.entries(cases))
    test(name, () => fc.assert(fc.asyncProperty(c, fc.nat(), (run, seed) => check(runner, run, seed)), { numRuns: 20, includeErrorInReport: true }))
}

describe('elements', () => {
  const { tag, attributes, attributeThere, attributeExact, attributeNumber, attributePattern, inside, insideSeveral, insidePattern } = elements
  cases({ tag, attributes, attributeThere, attributeExact, attributeNumber, attributePattern, inside, insideSeveral, insidePattern })
  const { text, textOther, textSpaces, textLayout, textExact, textRead, textReadSpaces, textOwn, textSeveral, textSeveralRead, textAround, textNone, textDoesNotFit, field, fieldAttribute, fieldEmpty, fieldInside, notField } = elements
  cases({ text, textOther, textSpaces, textLayout, textExact, textRead, textReadSpaces, textOwn, textSeveral, textSeveralRead, textAround, textNone, textDoesNotFit, field, fieldAttribute, fieldEmpty, fieldInside, notField })
  const { leftOut, leftOutTwice, leftOutComputed, leftOutComputedLength, several, computedBelowZero, limit, where, and, andInside, or, orRead } = elements
  cases({ leftOut, leftOutTwice, leftOutComputed, leftOutComputedLength, several, computedBelowZero, limit, where, and, andInside, or, orRead })
  const { comprehension, comprehensionWhere, callsItself, callsItselfOr, readTwice, readInside, readDistinct } = elements
  cases({ comprehension, comprehensionWhere, callsItself, callsItselfOr, readTwice, readInside, readDistinct })
})

describe('conditions', () => {
  const { some, someFails, none, noneFails, len, lenFails, andFails } = conditions
  cases({ some, someFails, none, noneFails, len, lenFails, andFails })
  const { compare, compareFails, compareTexts, compareAfter, tuples, tuplesFail, calculate, calculateFails, fits, fitsComputed } = conditions
  cases({ compare, compareFails, compareTexts, compareAfter, tuples, tuplesFail, calculate, calculateFails, fits, fitsComputed })
  const { someFor, noneFor, lenFor, forDoesNotFit, lenValues } = conditions
  cases({ someFor, noneFor, lenFor, forDoesNotFit, lenValues })
})

describe('behaviours', () => {
  const { click, actNothing, actSeveral, dragToSeveral, actHidden, clickDisabled, hoverDisabled, typeNotInField, dragNotDraggable, dragHidden, dragToHidden, dragPrevented } = behaviours
  cases({ click, actNothing, actSeveral, dragToSeveral, actHidden, clickDisabled, hoverDisabled, typeNotInField, dragNotDraggable, dragHidden, dragToHidden, dragPrevented })
  const { rightClick, hover, typeReplaces, typeTells, keypress, spaceDoesNotClick, enterSubmits, drag, dragNotTaken, mouseMoves, clickAlone, dragEvents, dragEventsNotTaken, dragCarries, assertFails, assertTooEarly } = behaviours
  cases({ rightClick, hover, typeReplaces, typeTells, keypress, spaceDoesNotClick, enterSubmits, drag, dragNotTaken, mouseMoves, clickAlone, dragEvents, dragEventsNotTaken, dragCarries, assertFails, assertTooEarly })
  const { fromPage, fromPageFiltered, whereNever, input, inputListed, inputListedTogether, inputNamed, inputFew, callPicks, callNever, callFails } = behaviours
  cases({ fromPage, fromPageFiltered, whereNever, input, inputListed, inputListedTogether, inputNamed, inputFew, callPicks, callNever, callFails })
  const { forEach, forWhere, forFails, forDoesNotFit, forValues, snapshot, snapshotThenNow, snapshotDoesNotFit } = behaviours
  cases({ forEach, forWhere, forFails, forDoesNotFit, forValues, snapshot, snapshotThenNow, snapshotDoesNotFit })
  const { matchFirst, matchElse, matchNothing, within, withinSeveral, withinGone, withinCall, freshApp } = behaviours
  cases({ matchFirst, matchElse, matchNothing, within, withinSeveral, withinGone, withinCall, freshApp })
})

describe('invariants', () => {
  const { holds, aboutNothing, brokenOnLoad, brokenByAction, brokenForAMoment, wholePage } = invariants
  cases({ holds, aboutNothing, brokenOnLoad, brokenByAction, brokenForAMoment, wholePage })
})

describe('laws', () => {
  for (const law of Object.values<Law<any, Runner>>(laws)) test(law.says, () => tryLaw(law, runner))
})
