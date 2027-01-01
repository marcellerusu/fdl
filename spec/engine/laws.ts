// What holds for any walk, or any page.

import assert from 'node:assert/strict'
import fc from 'fast-check'
import { law } from '../holes.ts'
import { check, type Runner } from './check.ts'
import type { Run } from './runs.ts'

// ---- walks --------------------------------------------------------------------------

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
const failuresOf = async (runner: Runner, { spec, page }: App, seed: number, walks: number, shrink: boolean) => {
  const { results } = await runner.run(spec.trim(), 'a.fdl', `<!doctype html><body>${page}</body>`, { walks, steps: 20, seed, shrink })
  return results.flatMap((r) => r.failures).sort((a, b) => a.walk.seed - b.walk.seed)
}

const seed = fc.nat(2 ** 31)
const few = fc.integer({ min: 1, max: 4 })
const shown = ({ spec, page }: App) => ({ fdl: spec, html: page })

export const seedRepeats = law("a walk's seed runs it again by itself: the same steps, values and failure", { seed }, async ({ seed }, runner: Runner) => {
  const app = buggy(6, 6, 0.1)
  const all = await failuresOf(runner, app, seed, 5, false)
  fc.pre(all.length > 0)
  for (const failure of all) assert.deepEqual(await failuresOf(runner, app, failure.walk.seed, 1, false), [failure])
}, { runs: 20, example: shown(buggy(6, 6, 0.1)) })

export const shrinksToFewest = law('a failure is shrunk to the fewest steps that give the same one', { seed, adds: few, writes: few }, async ({ seed, adds, writes }, runner: Runner) => {
  const app = buggy(adds, writes)
  const [asItWas] = await failuresOf(runner, app, seed, 1, false)
  fc.pre(asItWas !== undefined)
  const [shrunk] = await failuresOf(runner, app, seed, 1, true)
  assert.deepEqual([shrunk.message, shrunk.where], [asItWas.message, asItWas.where])
  const names = shrunk.walk.calls.map((call) => call.replace(/\(.*/, ''))
  assert.deepEqual(names, shrunk.where.code.includes('button') ? Array(adds).fill('add') : [...Array(writes).fill('write'), 'add'])
}, { runs: 20, example: shown(buggy(3, 2)) })

// ---- a bind that's left out ------------------------------------------------------------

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
type List = { a: number; b: number; li: number }

const same = (use: string, given: string, lists: List[]): Run => {
  const every = Array.from({ length: 13 }, (_, n) => n).join(' | ')
  return {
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
  }
}

const pages = Object.assign(lists, { examples: lists.filter((lists) => lists.length === 1).map((lists) => same('', '', lists).page) })
const { spec, page } = same('a(n) & b(n: n + 1)', 'nat(max: 2)', [{ a: 1, b: 2, li: 0 }, { a: 4, b: 5, li: 1 }, { a: 3, b: 3, li: 2 }])

export const leftOutIsAny = law('leaving a bind out is the same as trying every value', { use: uses, given, lists: pages }, ({ use, given, lists }, runner: Runner) =>
  check(runner, same(use, given, lists), 0), { runs: 200, example: { fdl: spec, html: page } })
