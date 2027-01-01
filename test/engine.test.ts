// Runs the cases in test/engine/, the reference for what a spec does on a page, in a real browser.

import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import fc from 'fast-check'
import { openRunner } from '../src/browser.ts'
import * as behaviours from './engine/behaviours.ts'
import * as conditions from './engine/conditions.ts'
import * as elements from './engine/elements.ts'
import * as invariants from './engine/invariants.ts'
import type { Case, Run } from './engine/runs.ts'

let runner: Awaited<ReturnType<typeof openRunner>>
before(async () => void (runner = await openRunner()))
after(() => runner.close())

/** Runs a case from a fresh page a few times, one step each, so what's picked at random differs. */
const check = async ({ spec, page, out }: Run, seed: number) => {
  const { results } = await runner.run(spec.trim(), 'a.fdl', `<!doctype html><body>${page}</body>`, { walks: 6, steps: 1, seed, shrink: false })
  const last = [...spec.matchAll(/\b(?:behaviour|invariant) (\w+)/g)].at(-1)![1]
  const its = results.filter((r) => r.decl === last)
  const passed = its.some((r) => r.passed > 0)
  const failures = its.flatMap((r) => r.failures).map((f) => ({ message: f.message, at: f.where.code, in: f.steps.map((s) => s.text) }))

  if (typeof out === 'object') {
    assert.ok(failures.length, `${last} should fail, and it ${passed ? 'passes' : 'never happens'}`)
    for (const failure of failures) assert.deepEqual(failure, out)
  } else {
    assert.deepEqual(results.flatMap((r) => r.failures.map((f) => `${r.name}: ${f.message}`)), [])
    assert.equal(passed ? 'passes' : 'never', out)
  }
}

const cases = (cases: Record<string, Case>) => {
  for (const [name, c] of Object.entries(cases))
    test(name, () => fc.assert(fc.asyncProperty(c, fc.nat(), check), { numRuns: 20, includeErrorInReport: true }))
}

describe('elements', () => {
  const { tag, attributes, attributeThere, attributeExact, attributeNumber, attributePattern, inside, insideSeveral, insidePattern } = elements
  cases({ tag, attributes, attributeThere, attributeExact, attributeNumber, attributePattern, inside, insideSeveral, insidePattern })
  const { text, textOther, textExact, textRead, textOwn, textNone, textDoesNotFit, field, fieldAttribute, fieldEmpty, fieldInside, notField } = elements
  cases({ text, textOther, textExact, textRead, textOwn, textNone, textDoesNotFit, field, fieldAttribute, fieldEmpty, fieldInside, notField })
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
  const { rightClick, hover, typeReplaces, typeTells, keypress, enterSubmits, drag, dragNotTaken, mouseMoves, dragEvents, dragEventsNotTaken, dragCarries, assertFails, assertTooEarly } = behaviours
  cases({ rightClick, hover, typeReplaces, typeTells, keypress, enterSubmits, drag, dragNotTaken, mouseMoves, dragEvents, dragEventsNotTaken, dragCarries, assertFails, assertTooEarly })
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

// ---- laws: for any walk --------------------------------------------------------

/**
 * An app with two bugs, both found by `add`: after `adds` of them, or after `writes` texts with no `look` since. So without
 * its `look`, a walk that finds the first can find the second instead. And by `chance` a third, from its own `Math.random`.
 */
const buggy = (adds: number, writes: number, chance = 0) => ({
  spec: `
    behaviour add() {
      click <button />
      assert none(<input data-full />)
      assert none(<button data-n="${adds}" />)
    }
    behaviour write(words: text) {
      type words <input />
    }
    behaviour look() {
      hover <p />
      assert none(<p data-unlucky />)
    }
  `,
  page: `
    <button data-n="0" onclick="this.dataset.n++">add</button>
    <input>
    <p>look</p>
    <script>
      const [input, p] = document.querySelectorAll('input, p')
      let written = 0
      input.oninput = () => input.toggleAttribute('data-full', ++written >= ${writes})
      p.onmousemove = () => {
        written = 0
        input.removeAttribute('data-full')
        p.toggleAttribute('data-unlucky', Math.random() < ${chance})
      }
    </script>
  `,
})
type App = ReturnType<typeof buggy>

/** The failures of `walks` walks of up to 20 steps, in the order of their walks. */
const failuresOf = async ({ spec, page }: App, seed: number, walks: number, shrink: boolean) => {
  const { results } = await runner.run(spec.trim(), 'a.fdl', `<!doctype html><body>${page}</body>`, { walks, steps: 20, seed, shrink })
  return results.flatMap((r) => r.failures).sort((a, b) => a.walk.seed - b.walk.seed)
}

const seeds = fc.nat(2 ** 31)
const few = fc.integer({ min: 1, max: 4 })
const law = <T extends [unknown, ...unknown[]]>(name: string, p: fc.IAsyncPropertyWithHooks<T>, numRuns = 20) =>
  test(name, () => fc.assert(p, { numRuns, includeErrorInReport: true }))

describe('laws', () => {
  law("a walk's seed runs it again by itself: the same steps, values and failure", fc.asyncProperty(seeds, async (seed) => {
    const app = buggy(6, 6, 0.1)
    const all = await failuresOf(app, seed, 5, false)
    fc.pre(all.length > 0)
    for (const failure of all) assert.deepEqual(await failuresOf(app, failure.walk.seed, 1, false), [failure])
  }))

  law('a failure is shrunk to the fewest steps that give the same one', fc.asyncProperty(seeds, few, few, async (seed, adds, writes) => {
    const app = buggy(adds, writes)
    const [asItWas] = await failuresOf(app, seed, 1, false)
    fc.pre(asItWas !== undefined)
    const [shrunk] = await failuresOf(app, seed, 1, true)
    assert.deepEqual([shrunk.message, shrunk.where], [asItWas.message, asItWas.where])
    const names = shrunk.walk.calls.map((call) => call.replace(/\(.*/, ''))
    assert.deepEqual(names, shrunk.where.code.includes('button') ? Array(adds).fill('add') : [...Array(writes).fill('write'), 'add'])
  }))

  // each uses `n` in a way that says what it can be: on the element, calculated, in a limit, or in several patterns
  const uses = fc.constantFrom(
    '<ul data-a={n} data-b={n} />',
    '<ul data-a={n}><li>{n}</li></ul>',
    '<ul data-a={3 * n - 1} />',
    '<ul data-a={n + 1} data-b={4 - n} />',
    '<ul data-a={n} data-b={n * n} />',
    '<ul data-a={n | 5} data-b={n} />',
    '<ul data-a={nat(min: n, max: n + 1)} data-b={n} />',
    'a(n) & b(n: n + 1)',
    'a(n) | b(n: n + 3)',
    'a_up_to(top: n)',
    'a_up_to(top: 2 * n) & b(n: n + 1)',
    'a_up_to(top: 5 - n)',
    'a_near(mid: n) & b(n)',
    '<ul>{li_up_to(top: n)}</ul> & b(n)',
    'a_then(next: 2 * n) & b(n)',
    'a_then(next: n)',
    'a_up_to(top: 3, n)',
    'few(k: n) & a(n)',
    'few(k: n - 1) & a(n)',
  )
  const given = fc.constantFrom('nat', 'nat(max: 2)', 'nat(min: 2)', '1 | nat(min: 4)')
  const lists = fc.array(fc.record({ a: fc.nat(5), b: fc.nat(5), li: fc.nat(5) }), { maxLength: 8 })
  law('leaving a bind out is the same as trying every value', fc.asyncProperty(uses, given, lists, async (use, given, lists) => {
    const every = Array.from({ length: 13 }, (_, n) => n).join(' | ')
    await check({
      spec: `
        pattern a(n: nat) is <ul data-a={n} />
        pattern b(n: nat) is <ul data-b={n} />
        pattern a_up_to(top: nat, n: nat(max: top)) is <ul data-a={n} />
        pattern a_near(mid: nat, n: nat(min: mid - 1, max: mid + 1)) is <ul data-a={n} />
        pattern li_up_to(top: nat, n: nat(max: top)) is <li>{n}</li>
        pattern a_then(k: nat, next: nat) where next == k + 1 is <ul data-a={k} />
        pattern few(k: nat(max: 2)) is <ul />
        pattern p(n: nat) is ${use}
        behaviour same() {
          assert len(p) == len(p(n: ${every}))
          assert len(p(n: ${given})) == len(p(n: (${every}) & (${given})))
        }
      `,
      page: lists.map(({ a, b, li }) => `<ul data-a="${a}" data-b="${b}"><li>${li}</li></ul>`).join('\n'),
      out: 'passes',
    }, 0)
  }), 200)
})
