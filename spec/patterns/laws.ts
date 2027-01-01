// What holds for any pattern about values.

import assert from 'node:assert/strict'
import fc from 'fast-check'
import { valuePattern } from '../../src/patterns/index.ts'
import { law as anyLaw, type Holes, type Values } from '../holes.ts'

const law = <Where extends Holes>(says: string, where: Where, holds: (holes: Values<Where>) => void) => anyLaw(says, where, holds, { runs: 1000 })

const word = fc.stringMatching(/^[A-Z][a-z]{0,5}$/)
const limits = fc.tuple(fc.nat(10), fc.nat(10)).map(([min, more]) => `nat(min: ${min}, max: ${min + more})`)
const lengths = fc.tuple(fc.constantFrom('text', 'rawstring'), limits).map(([name, limits]) => `${name}(length: ${limits})`)
const part = fc.oneof(limits, lengths, fc.constantFrom('nat', 'bool', 'text', 'rawstring', 'true', 'false'), fc.nat(20).map(String), word.map((s) => `"${s}"`))

// the parts of one with `|`
const some = fc.array(part, { minLength: 1, maxLength: 4 })
const parts = Object.assign(some, { examples: some.map((parts) => parts.join(' | ')) })
const text = Object.assign(fc.oneof(fc.nat(20).map(String), fc.constantFrom('true', 'false', '', '-1', '1.5'), word, fc.string()), { examples: fc.oneof(fc.nat(20).map(String), fc.constantFrom('true', '-1', '1.5'), word) })
const seed = fc.integer()
const or = (parts: string[]) => valuePattern(parts.join(' | '))

// ---- what fits a pattern --------------------------------------------------------------

export const generatesWhatFits = law('what a pattern generates, it matches', { pattern: parts, seed }, ({ pattern: parts, seed }) => {
  const made = or(parts).generate(seed)
  assert.equal(or(parts).matches(made), true, `generated ${JSON.stringify(made)}`)
})

// or it couldn't be found again
export const generatesPlainText = law('what a pattern generates has no spaces that a page would drop', { pattern: parts, seed }, ({ pattern: parts, seed }) => {
  const made = or(parts).generate(seed)
  assert.equal(made.replace(/\s+/g, ' ').trim(), made)
})

export const listsAll = law('the list of all that a pattern can be has every text it matches, once each', { a: parts, b: parts, text }, ({ a, b, text }) => {
  const p = valuePattern(`(${a.join(' | ')}) & (${[...b, a[0]].join(' | ')})`) // (so that something fits both)
  fc.pre(p.size <= 1000)
  const all = p.all()
  assert.equal(new Set(all).size, all.length)
  for (const t of [text, ...all, ...Array.from({ length: 21 }, (_, n) => `${n}`)]) assert.equal(all.includes(t), p.matches(t), JSON.stringify(t))
})

// ---- | and & ------------------------------------------------------------------------

export const orIsAny = law('| matches when any part does', { pattern: parts, text }, ({ pattern: parts, text }) =>
  assert.equal(or(parts).matches(text), parts.some((part) => valuePattern(part).matches(text))))

export const orInAnyOrder = law('the order of | never matters', { pattern: parts, text }, ({ pattern: parts, text }) =>
  assert.equal(or(parts).matches(text), or([...parts].reverse()).matches(text)))

// two patterns, and texts that are likely to fit either
const two = { p: parts, q: parts, seed, other: text }
const src = (parts: string[]) => `(${parts.join(' | ')})`
const textsOf = ({ p, q, seed, other }: Values<typeof two>) => [or(p).generate(seed), or(q).generate(seed), other, '0', '7', 'true']
// `p & q`, or undefined if it's a mistake because nothing fits both
const and = (p: string[], q: string[]) => {
  try {
    return valuePattern(`${src(p)} & ${src(q)}`)
  } catch (e) {
    assert.match((e as Error).message, /can never match: nothing fits both$/)
  }
}

export const andIsBoth = law('& matches when both do, and is a mistake only if nothing does', two, (t) => {
  const it = and(t.p, t.q)
  for (const text of textsOf(t)) assert.equal(it?.matches(text) ?? false, or(t.p).matches(text) && or(t.q).matches(text), JSON.stringify(text))
})

export const andGeneratesBoth = law('what & generates, both match', { p: parts, q: parts, seed }, ({ p, q, seed }) => {
  const made = and(p, q)?.generate(seed)
  if (made !== undefined) assert.ok(or(p).matches(made) && or(q).matches(made), `generated ${JSON.stringify(made)}`)
})

export const andInAnyOrder = law('the order of & never matters', two, (t) => {
  const [pq, qp] = [and(t.p, t.q), and(t.q, t.p)]
  assert.equal(pq === undefined, qp === undefined)
  for (const text of textsOf(t)) assert.equal(pq?.matches(text), qp?.matches(text), JSON.stringify(text))
})

// ---- names and calls ----------------------------------------------------------------

export const nameIsItsDefinition = law('a name means the same as what it is defined as', { pattern: parts, text }, ({ pattern: parts, text }) =>
  assert.equal(valuePattern('A', {}, `pattern A is ${parts.join(' | ')}`).matches(text), or(parts).matches(text)))

// a body with its binds' values, without calling anything. On its own, `a` is a value, so it's written out
const withValues = (body: string, values: Record<string, number>) => valuePattern(body.replace(/(?<=^|\(|\| )[ab](?= \||\)|$)/g, (name) => `${values[name]}`), values)

// a body that uses `a` and `b`, which are given each way
const withBoth = fc.constantFrom('nat(min: a, max: a + b)', 'a | b', 'text(length: a)', 'nat(max: a) | text(length: nat(min: b))', 'nat(min: a) & nat(max: b)', '(a | 1 | b) & nat(max: 9)')

export const callIsItsBody = law('a call means the same as the body with its values', { body: withBoth, a: fc.nat(12), b: fc.nat(12), text }, ({ body, a, b, text }) => {
  const call = valuePattern('P(a: x, b: y)', { x: a, y: b }, `pattern P(a: nat, b: nat) is ${body}`)
  for (const t of [text, `${a}`, `${b}`, 'x']) assert.equal(call.matches(t), withValues(body, { a, b }).matches(t), JSON.stringify(t))
})

// ---- a bind that's left out, or given a pattern -------------------------------------

const withOne = fc.constantFrom('nat(max: a)', 'nat(min: a)', 'nat(max: 10 - a)', 'nat(min: a - 1, max: a + 1)', 'nat(min: a) & nat(max: a)', 'nat(min: 2 * a) & nat(max: 12)', 'nat(max: a) | nat(min: 9)', 'a | "x"', 'text(length: a)', 'text(length: nat(min: a))')
const allowed = fc.constantFrom('nat', 'nat(max: 7)', 'nat(min: 3)', '2 | 7', '1 | nat(min: 6)')
const short = fc.oneof(fc.nat(15).map(String), fc.constantFrom('', 'x', 'abc', 'abcdefgh'))

export const leftOutIsAny = law('leaving a bind out is the same as trying every value', { body: withOne, allowed, text: short }, ({ body, allowed, text }) => {
  const define = `pattern P(a: ${allowed}) is ${body} pattern Q(a: nat) is ${body}`
  const some = Array.from({ length: 40 }, (_, a) => a).filter((a) => valuePattern(allowed).matches(`${a}`)).some((a) => withValues(body, { a }).matches(text))
  assert.equal(valuePattern('P', {}, define).matches(text), some)
  assert.equal(valuePattern(`Q(a: ${allowed})`, {}, define).matches(text), some)
})

// ---- where --------------------------------------------------------------------------

// `value` and `a` are numbers in all of these
const CONDS: [src: string, passes: (value: number, a: number) => boolean][] = [
  ['value == a', (v, a) => v === a],
  ['value != a', (v, a) => v !== a],
  ['a + 1 == value', (v, a) => v === a + 1],
  ['value * 2 == a', (v, a) => v * 2 === a],
  ['2 * value != a', (v, a) => 2 * v !== a],
  ['value - 3 == a', (v, a) => v - 3 === a],
  ['nat(max: a, value)', (v, a) => v <= a],
  ['nat(min: a, value: 10 - value)', (v, a) => 10 - v >= a],
  ['a != 4', (_, a) => a !== 4],
  ['(value, a) != (3, 2)', (v, a) => v !== 3 || a !== 2],
]
type Conds = typeof CONDS
const whereOf = (conds: Conds) => conds.map(([src]) => src).join(' and ')
const upTo = (maxLength: number) => {
  const conds = fc.array(fc.constantFrom(...CONDS), { minLength: 1, maxLength })
  return Object.assign(conds, { examples: conds.map(whereOf) })
}
const numbers = fc.constantFrom('nat', 'nat(max: 7)', '1 | 4 | nat(min: 6)')

export const whereKeeps = law('a `where` keeps the values that pass', { conds: upTo(3), body: numbers, a: fc.nat(9), value: fc.nat(15) }, ({ conds, body, a, value }) => {
  const p = valuePattern('P(a: x)', { x: a }, `pattern P(a: nat, value) where ${whereOf(conds)} is ${body}`)
  assert.equal(p.matches(`${value}`), valuePattern(body).matches(`${value}`) && conds.every(([, passes]) => passes(value, a)))
})

export const whereLeftOutIsAny = law('with a `where`, leaving a bind out is the same as trying every value too', { conds: upTo(2), body: numbers, value: fc.nat(15) }, ({ conds, body, value }) => {
  const define = `pattern P(a: nat(max: 9), value) where ${whereOf(conds)} is ${body}`
  const some = Array.from({ length: 10 }, (_, a) => a).some((a) => conds.every(([, passes]) => passes(value, a)))
  const fits = valuePattern(body).matches(`${value}`) && some
  try {
    assert.equal(valuePattern('P', {}, define).matches(`${value}`), fits)
  } catch (e) {
    // a mistake only if nothing fits
    if ((e as Error).message !== '`P` can never match') throw e
    assert.equal(fits, false)
  }
})
