// Runs the cases in spec/patterns/, the reference for what patterns about values mean, and the laws that hold for all of them.

import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import fc from 'fast-check'
import { valuePattern } from '../src/patterns/index.ts'
import { tryLaw, type Law } from './holes.ts'
import * as both from './patterns/both.ts'
import * as calls from './patterns/calls.ts'
import * as laws from './patterns/laws.ts'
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
  const { nat, natBetween, natFrom, natUpTo, natAround, natEmpty, bool, text, textLength, textEmoji, textBetween, textUpTo, textLengths, textAnyLength, textComputed, textEmpty } = primitives
  means({ nat, natBetween, natFrom, natUpTo, natAround, natEmpty, bool, text, textLength, textEmoji, textBetween, textUpTo, textLengths, textAnyLength, textComputed, textEmpty })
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

describe('laws', () => {
  for (const law of Object.values<Law<any>>(laws)) test(law.says, () => tryLaw(law, undefined))
})
