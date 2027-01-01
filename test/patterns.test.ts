// Runs the cases in test/patterns/, the reference for what patterns about values mean, and the laws that hold for all of them.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import fc from 'fast-check'
import { valuePattern } from '../src/patterns/index.ts'
import * as both from './patterns/both.ts'
import * as calls from './patterns/calls.ts'
import * as named from './patterns/named.ts'
import type { Case, Meaning } from './patterns/pattern.ts'
import * as primitives from './patterns/primitives.ts'
import * as values from './patterns/values.ts'
import * as where from './patterns/where.ts'

const check = ({ define, src, given, matches, doesNotMatch }: Meaning) => {
  const p = valuePattern(src, given, define)
  for (const text of matches) assert.equal(p.matches(text), true, `${src} should match ${JSON.stringify(text)}`)
  for (const text of doesNotMatch) assert.equal(p.matches(text), false, `${src} shouldn't match ${JSON.stringify(text)}`)
}

const means = (cases: Record<string, Case>) => {
  for (const [name, c] of Object.entries(cases)) test(name, () => fc.assert(fc.property(c, check), { includeErrorInReport: true }))
}

describe('primitives', () => {
  const { nat, natBetween, natFrom, natUpTo, natFromBelow, natAround, natEmpty, bool, text, textLength, textEmoji, textBetween, textUpTo, textLengths, textAnyLength, textComputed, textEmpty } = primitives
  means({ nat, natBetween, natFrom, natUpTo, natFromBelow, natAround, natEmpty, bool, text, textLength, textEmoji, textBetween, textUpTo, textLengths, textAnyLength, textComputed, textEmpty })
  for (const [src, message] of Object.entries(primitives.mistakes)) test(`mistake: ${src}`, () => assert.throws(() => valuePattern(src, { name: 'milk' }), { message }))
})

describe('values', () => {
  const { number, string, quoted, yes, orNumbers, orStrings, orMixed, orText } = values
  means({ number, string, quoted, yes, orNumbers, orStrings, orMixed, orText })
})

describe('&', () => {
  const { mistakes, ...cases } = both
  means(cases)
  for (const [src, message] of Object.entries(mistakes)) test(`mistake: ${src}`, () => assert.throws(() => valuePattern(src), { message }))
})

describe('named', () => {
  const { mistakes, ...cases } = named
  means(cases)
  for (const [define, message] of Object.entries(mistakes)) test(`mistake: ${define}`, () => assert.throws(() => valuePattern('A', {}, define), { message }))
})

describe('called', () => {
  const { mistakes, ...cases } = calls
  means(cases)
  for (const [define, src, message] of mistakes) test(`mistake: ${define}: ${src}`, () => assert.throws(() => valuePattern(src, {}, define), { message }))
})

describe('where', () => {
  const { mistakes, ...cases } = where
  means(cases)
  for (const [define, src, message] of mistakes) test(`mistake: ${define}: ${src}`, () => assert.throws(() => valuePattern(src, {}, define), { message }))
})

// ---- laws: for any pattern -----------------------------------------------------

const word = fc.stringMatching(/^[A-Z][a-z]{0,5}$/)
const limits = fc.tuple(fc.nat(10), fc.nat(10)).map(([min, more]) => `nat(min: ${min}, max: ${min + more})`)
const lengths = fc.tuple(fc.constantFrom('text', 'rawstring'), limits).map(([name, limits]) => `${name}(length: ${limits})`)
const part = fc.oneof(limits, lengths, fc.constantFrom('nat', 'bool', 'text', 'rawstring', 'true', 'false'), fc.nat(20).map(String), word.map((s) => `"${s}"`))
const parts = fc.array(part, { minLength: 1, maxLength: 4 })
const text = fc.oneof(fc.nat(20).map(String), fc.constantFrom('true', 'false', '', '-1', '1.5'), word, fc.string())
const or = (parts: string[]) => valuePattern(parts.join(' | '))
const law = <T extends [unknown, ...unknown[]]>(name: string, p: fc.IPropertyWithHooks<T>) =>
  test(name, () => fc.assert(p, { numRuns: 1000, includeErrorInReport: true }))

describe('laws', () => {
  law('what it generates, it matches', fc.property(parts, fc.integer(), (parts, seed) => {
    const made = or(parts).generate(seed)
    assert.equal(or(parts).matches(made), true, `generated ${JSON.stringify(made)}`)
  }))

  law('all of it is every text that it matches, once each', fc.property(parts, parts, text, (a, b, text) => {
    const p = valuePattern(`(${a.join(' | ')}) & (${[...b, a[0]].join(' | ')})`) // (so that something fits both)
    fc.pre(p.size <= 1000)
    const all = p.all()
    assert.equal(new Set(all).size, all.length)
    for (const t of [text, ...all, ...Array.from({ length: 21 }, (_, n) => `${n}`)]) assert.equal(all.includes(t), p.matches(t), JSON.stringify(t))
  }))

  // or it couldn't be found again
  law('what it generates has no spaces that a page would drop', fc.property(parts, fc.integer(), (parts, seed) => {
    const made = or(parts).generate(seed)
    assert.equal(made.replace(/\s+/g, ' ').trim(), made)
  }))

  law('a name means the same as what it is defined as', fc.property(parts, text, (parts, text) =>
    assert.equal(valuePattern('A', {}, `pattern A is ${parts.join(' | ')}`).matches(text), or(parts).matches(text))))

  // a body with its binds' values, without calling anything. On its own, `a` is a value, so it's written out
  const withValues = (body: string, values: Record<string, number>) => valuePattern(body.replace(/(?<=^|\(|\| )[ab](?= \||\)|$)/g, (name) => `${values[name]}`), values)
  // a body that uses `a` and `b`, which are given each way
  const body = fc.constantFrom('nat(min: a, max: a + b)', 'a | b', 'text(length: a)', 'nat(max: a) | text(length: nat(min: b))', 'nat(min: a) & nat(max: b)', '(a | 1 | b) & nat(max: 9)')
  law('a call means the same as the body with its values', fc.property(body, fc.nat(12), fc.nat(12), text, (body, a, b, text) => {
    const call = valuePattern('P(a: x, b: y)', { x: a, y: b }, `pattern P(a: nat, b: nat) is ${body}`)
    for (const t of [text, `${a}`, `${b}`, 'x']) assert.equal(call.matches(t), withValues(body, { a, b }).matches(t), JSON.stringify(t))
  }))

  // with `a` left out, or given a pattern
  const uses = fc.constantFrom('nat(max: a)', 'nat(min: a)', 'nat(max: 10 - a)', 'nat(min: a - 1, max: a + 1)', 'nat(min: a) & nat(max: a)', 'nat(min: 2 * a) & nat(max: 12)', 'nat(max: a) | nat(min: 9)', 'a | "x"', 'text(length: a)', 'text(length: nat(min: a))')
  const allowed = fc.constantFrom('nat', 'nat(max: 7)', 'nat(min: 3)', '2 | 7', '1 | nat(min: 6)')
  const short = fc.oneof(fc.nat(15).map(String), fc.constantFrom('', 'x', 'abc', 'abcdefgh'))
  law('leaving a bind out is the same as trying every value', fc.property(uses, allowed, short, (body, allowed, text) => {
    const define = `pattern P(a: ${allowed}) is ${body} pattern Q(a: nat) is ${body}`
    const some = Array.from({ length: 40 }, (_, a) => a).filter((a) => valuePattern(allowed).matches(`${a}`)).some((a) => withValues(body, { a }).matches(text))
    assert.equal(valuePattern('P', {}, define).matches(text), some)
    assert.equal(valuePattern(`Q(a: ${allowed})`, {}, define).matches(text), some)
  }))

  // `value` and `a` are numbers in all of these
  const conds = fc.constantFrom<[string, (value: number, a: number) => boolean]>(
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
  )
  const numbers = fc.constantFrom('nat', 'nat(max: 7)', '1 | 4 | nat(min: 6)')
  law('a `where` keeps the values that pass', fc.property(fc.array(conds, { minLength: 1, maxLength: 3 }), numbers, fc.nat(9), fc.nat(15), (conds, body, a, value) => {
    const p = valuePattern('P(a: x)', { x: a }, `pattern P(a: nat, value) where ${conds.map(([src]) => src).join(' and ')} is ${body}`)
    assert.equal(p.matches(`${value}`), valuePattern(body).matches(`${value}`) && conds.every(([, passes]) => passes(value, a)))
  }))

  law('with a `where`, leaving a bind out is the same as trying every value too', fc.property(fc.array(conds, { minLength: 1, maxLength: 2 }), numbers, fc.nat(15), (conds, body, value) => {
    const define = `pattern P(a: nat(max: 9), value) where ${conds.map(([src]) => src).join(' and ')} is ${body}`
    const some = Array.from({ length: 10 }, (_, a) => a).some((a) => conds.every(([, passes]) => passes(value, a)))
    const fits = valuePattern(body).matches(`${value}`) && some
    try {
      assert.equal(valuePattern('P', {}, define).matches(`${value}`), fits)
    } catch (e) {
      // a mistake only if nothing fits
      if ((e as Error).message !== '`P` can never match') throw e
      assert.equal(fits, false)
    }
  }))

  law('| matches when any part does', fc.property(parts, text, (parts, text) =>
    assert.equal(or(parts).matches(text), parts.some((part) => valuePattern(part).matches(text)))))

  law('the order of | never matters', fc.property(parts, text, (parts, text) =>
    assert.equal(or(parts).matches(text), or([...parts].reverse()).matches(text))))

  // two patterns, and texts that are likely to fit either
  const two = fc.record({ p: parts, q: parts, seed: fc.integer(), other: text })
  const src = (parts: string[]) => `(${parts.join(' | ')})`
  const textsOf = ({ p, q, seed, other }: { p: string[]; q: string[]; seed: number; other: string }) => [or(p).generate(seed), or(q).generate(seed), other, '0', '7', 'true']
  // `p & q`, or undefined if it's a mistake because nothing fits both
  const and = (p: string[], q: string[]) => {
    try {
      return valuePattern(`${src(p)} & ${src(q)}`)
    } catch (e) {
      assert.match((e as Error).message, /can never match: nothing fits both$/)
    }
  }

  law('& matches when both do, and is a mistake only if nothing does', fc.property(two, (t) => {
    const it = and(t.p, t.q)
    for (const text of textsOf(t)) assert.equal(it?.matches(text) ?? false, or(t.p).matches(text) && or(t.q).matches(text), JSON.stringify(text))
  }))

  law('what & generates, both match', fc.property(two, ({ p, q, seed }) => {
    const made = and(p, q)?.generate(seed)
    if (made !== undefined) assert.ok(or(p).matches(made) && or(q).matches(made), `generated ${JSON.stringify(made)}`)
  }))

  law('the order of & never matters', fc.property(two, (t) => {
    const [pq, qp] = [and(t.p, t.q), and(t.q, t.p)]
    assert.equal(pq === undefined, qp === undefined)
    for (const text of textsOf(t)) assert.equal(pq?.matches(text), qp?.matches(text), JSON.stringify(text))
  }))
})
