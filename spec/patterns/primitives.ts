import fc from 'fast-check'
import { pattern } from './pattern.ts'

// a whole number from 0 up, written the one way it can be
export const nat = pattern({ n: fc.nat() }, ({ n }) => ({
  src: 'nat',
  matches: ['0', `${n}`],
  doesNotMatch: ['', '-1', '1.5', '3.0', '007', '0x3', '1e1', ' 3', 'abc'],
}))

// both limits are included
export const natBetween = pattern({ min: fc.nat(), more: fc.nat() }, ({ min, more }) => ({
  src: `nat(min: ${min}, max: ${min + more})`,
  matches: [`${min}`, `${min + more}`],
  doesNotMatch: [`${min - 1}`, `${min + more + 1}`, `${min}.0`, `0${min}`, ''],
}))

export const natFrom = pattern({ min: fc.nat() }, ({ min }) => ({
  src: `nat(min: ${min})`,
  matches: [`${min}`, `${min + 1}`],
  doesNotMatch: [`${min - 1}`, ''],
}))

export const natUpTo = pattern({ max: fc.nat() }, ({ max }) => ({
  src: `nat(max: ${max})`,
  matches: ['0', `${max}`],
  doesNotMatch: [`${max + 1}`, '-1', ''],
}))

// a limit can be below 0, but a nat never is
export const natFromBelow = pattern({ min: fc.integer({ min: 1 }) }, ({ min }) => ({
  src: `nat(min: -${min})`,
  matches: ['0', '7'],
  doesNotMatch: ['-1', `-${min}`, ''],
}))

// limits can be computed. When n is 0, the lower one is -1
export const natAround = pattern({ n: fc.nat() }, ({ n }) => ({
  src: 'nat(min: n - 1, max: n + 1)',
  given: { n },
  matches: [`${n}`, `${n + 1}`],
  doesNotMatch: [`${n - 2}`, `${n + 2}`, ''],
}))

// computed limits can leave nothing between them. Written out, that's a mistake
export const natEmpty = pattern({ n: fc.integer({ min: 3, max: 1000 }) }, ({ n }) => ({
  src: 'nat(min: n, max: 2)',
  given: { n },
  matches: [],
  doesNotMatch: ['0', '2', '3', `${n}`, ''],
}))

// `true | false`
export const bool = pattern({}, () => ({
  src: 'bool',
  matches: ['true', 'false'],
  doesNotMatch: ['', 'True', ' true', 'yes', '1'],
}))

// any text. They match the same, and only generate differently
export const text = pattern({ name: fc.constantFrom('text', 'rawstring'), s: fc.string() }, ({ name, s }) => ({
  src: name,
  matches: [s, '', '3', 'true'],
  doesNotMatch: [],
}))

// counted as JavaScript and HTML's `maxlength` do. Spaces count too
export const textLength = pattern({ name: fc.constantFrom('text', 'rawstring'), s: fc.string({ unit: 'grapheme' }) }, ({ name, s }) => ({
  src: `${name}(length: ${s.length})`,
  matches: [s, 'x'.repeat(s.length), ' '.repeat(s.length)],
  doesNotMatch: [`${s}x`, `${s} `],
}))

export const textEmoji = pattern({}, () => ({
  src: 'text(length: 2)',
  matches: ['ab', '🎉'],
  doesNotMatch: ['', 'a', 'a🎉', '🎉🎉'],
}))

// a length is a nat, so a pattern for a nat says which lengths fit
export const textBetween = pattern({ min: fc.integer({ min: 1, max: 20 }), more: fc.nat(20) }, ({ min, more }) => ({
  src: `text(length: nat(min: ${min}, max: ${min + more}))`,
  matches: ['x'.repeat(min), 'x'.repeat(min + more)],
  doesNotMatch: ['', 'x'.repeat(min - 1), 'x'.repeat(min + more + 1)],
}))

export const textUpTo = pattern({ max: fc.nat(20) }, ({ max }) => ({
  src: `text(length: nat(max: ${max}))`,
  matches: ['', 'x'.repeat(max)],
  doesNotMatch: ['x'.repeat(max + 1)],
}))

export const textLengths = pattern({}, () => ({
  src: 'text(length: 2 | nat(min: 4))',
  matches: ['ab', 'abcd', 'abcdefgh'],
  doesNotMatch: ['', 'a', 'abc'],
}))

export const textAnyLength = pattern({ s: fc.string() }, ({ s }) => ({
  src: 'text(length: nat)',
  matches: [s, ''],
  doesNotMatch: [],
}))

export const textComputed = pattern({ n: fc.integer({ min: 1, max: 20 }) }, ({ n }) => ({
  src: 'text(length: n - 1)',
  given: { n },
  matches: ['x'.repeat(n - 1)],
  doesNotMatch: ['x'.repeat(n)],
}))

// computed, it can be below 0. Written out, that's a mistake
export const textEmpty = pattern({ n: fc.integer({ min: 1, max: 20 }) }, ({ n }) => ({
  src: 'text(length: 0 - n)',
  given: { n },
  matches: [],
  doesNotMatch: ['', 'x'],
}))

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  'nat(min: 5, max: 3)': '`nat(min: 5, max: 3)` can never match: its `min` is more than its `max`',
  'nat(max: -1)': '`nat(max: -1)` can never match: a nat is 0 or more',
  'nat(max: 1.5)': '`nat`: `max` is a whole number, got 1.5',
  'nat(min: "a")': '`nat`: `min` is a whole number, got "a"',
  'nat(min: name)': '`nat`: `min` is a whole number, got "milk"',
  'nat(min: 2 + 3, max: 4)': '`nat(min: 5, max: 4)` can never match: its `min` is more than its `max`',
  'nat(size: 3)': '`nat` has no `size`: it has `min` and `max`',
  'nat(max: 3, max: 4)': '`nat`: `max` is given twice',
  'nat(3)': '`nat`: this needs a label, e.g. nat(max: 3)',
  'nat(max: nat(max: 10))': '`nat`: `max` is one number, so it can\'t be a pattern',

  'text(length: 1.5)': '`text`: `length` is a whole number, got 1.5',
  'text(length: "a")': '`text`: `length` is a whole number, got "a"',
  'text(length: text)': '`text`: `length` is a whole number, got text',
  'text(length: -1)': '`text(length: -1)` can never match: a length is 0 or more',
  'text(length: nat(min: 5, max: 3))': '`nat(min: 5, max: 3)` can never match: its `min` is more than its `max`',
  'text(max: 3)': '`text` has no `max`: it has `length`',
  'bool(3)': '`bool` takes no arguments',
  'rawstring(5)': '`rawstring`: this needs a label, e.g. rawstring(length: 3)',
}
