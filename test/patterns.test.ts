// Runs the cases in test/patterns/, the reference for what patterns about values mean, and the laws that hold for all of them.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import fc from 'fast-check'
import { valuePattern } from '../src/patterns/index.ts'
import * as both from './patterns/both.ts'
import * as named from './patterns/named.ts'
import type { Case, Meaning } from './patterns/pattern.ts'
import * as primitives from './patterns/primitives.ts'
import * as values from './patterns/values.ts'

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

  // or it couldn't be found again
  law('what it generates has no spaces that a page would drop', fc.property(parts, fc.integer(), (parts, seed) => {
    const made = or(parts).generate(seed)
    assert.equal(made.replace(/\s+/g, ' ').trim(), made)
  }))

  law('a name means the same as what it is defined as', fc.property(parts, text, (parts, text) =>
    assert.equal(valuePattern('A', {}, `pattern A is ${parts.join(' | ')}`).matches(text), or(parts).matches(text))))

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
