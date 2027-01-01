import fc from 'fast-check'
import { pattern } from './pattern.ts'

// A `where` on a pattern about values. `value` is the thing it matches, listed among its binds to be mentioned there.

// ---- it keeps the values that pass ------------------------------------------

const DOUBLE = 'pattern Double(half: nat, value) where value == half * 2 is nat'

export const equal = pattern({ n: fc.nat() }, ({ n }) => ({
  define: DOUBLE,
  src: `Double(half: ${n})`,
  matches: [`${2 * n}`],
  doesNotMatch: [`${2 * n + 1}`, `${2 * n + 2}`, 'a', ''],
}))

// what's left out, or only has a pattern, has some value that passes
export const equalSome = pattern({}, () => ({
  define: DOUBLE,
  src: 'Double(half: nat(max: 3))',
  matches: ['0', '2', '4', '6'],
  doesNotMatch: ['1', '3', '8', '-2'],
}))

// the calculation can be on the side of `value`
export const calculated = pattern({ n: fc.nat() }, ({ n }) => ({
  define: 'pattern Half(of: nat, value) where value * 2 == of is nat',
  src: 'Half(of: x)',
  given: { x: 2 * n },
  matches: [`${n}`],
  doesNotMatch: [`${n + 1}`, `${2 * n + 1}`],
}))

export const calculatedNever = pattern({ n: fc.nat() }, ({ n }) => ({
  define: 'pattern Half(of: nat, value) where value * 2 == of is nat',
  src: 'Half(of: x)',
  given: { x: 2 * n + 1 },
  matches: [],
  doesNotMatch: [`${n}`, `${n + 1}`],
}))

export const differs = pattern({ n: fc.nat() }, ({ n }) => ({
  define: 'pattern Other(than: nat, value) where value != than is nat',
  src: `Other(than: ${n})`,
  matches: [`${n + 1}`, `${n + 2}`],
  doesNotMatch: [`${n}`, 'a', ''],
}))

export const differsFromTexts = pattern({}, () => ({
  define: 'pattern Name(value) where value != "" and value != "none" is text',
  src: 'Name',
  matches: ['a', 'None', 'none at all', '0'],
  doesNotMatch: ['', 'none'],
}))

// and it's still true once it's joined with others
export const differsJoined = pattern({}, () => ({
  define: 'pattern Other(than: nat, value) where value != than is nat',
  src: 'Other(than: 3) & Other(than: 5) & nat(min: 2, max: 6) | "x"',
  matches: ['2', '4', '6', 'x'],
  doesNotMatch: ['1', '3', '5', '7'],
}))

export const differsOneOfSeveral = pattern({}, () => ({
  define: 'pattern P(value) where value != 5 and value != "a" is 1 | 5 | "a" | "b" | nat(min: 9)',
  src: 'P',
  matches: ['1', 'b', '9'],
  doesNotMatch: ['5', 'a', '2'],
}))

// a pattern about `value` is the same as joining it with `&`
export const fits = pattern({ n: fc.integer({ min: 2, max: 1000 }) }, ({ n }) => ({
  define: 'pattern AtMost(n: nat) is nat(max: n) pattern Between(top: nat, value) where AtMost(n: top, value) is nat(min: 2)',
  src: `Between(top: ${n})`,
  matches: ['2', `${n}`],
  doesNotMatch: ['1', `${n + 1}`],
}))

// about the other binds: all or nothing
export const aboutBinds = pattern({ n: fc.nat() }, ({ n }) => ({
  define: 'pattern Between(lo: nat, hi: nat) where lo != hi is nat(min: lo, max: hi)',
  src: 'Between(lo: a, hi: b)',
  given: { a: n, b: n + 1 },
  matches: [`${n}`, `${n + 1}`],
  doesNotMatch: [`${n + 2}`],
}))

export const aboutBindsNever = pattern({ n: fc.nat() }, ({ n }) => ({
  define: 'pattern Between(lo: nat, hi: nat) where lo != hi is nat(min: lo, max: hi)',
  src: 'Between(lo: a, hi: b)',
  given: { a: n, b: n },
  matches: [],
  doesNotMatch: [`${n}`],
}))

export const used = pattern({}, () => ({
  define: `${DOUBLE} pattern Few is Double(half: 1 | 2) | "many"`,
  src: 'Few',
  matches: ['2', '4', 'many'],
  doesNotMatch: ['1', '3', '6'],
}))

// as a text's length, where `value` is the length
export const length = pattern({}, () => ({
  define: DOUBLE,
  src: 'text(length: Double(half: nat(max: 2)))',
  matches: ['', 'ab', 'abcd'],
  doesNotMatch: ['a', 'abc', 'abcdef', '2'],
}))

// ---- mistakes: a use, with the definitions it needs -------------------------------------------

export const mistakes: [define: string, src: string, message: string][] = [
  // with no end of values for `half`, there's no end of gaps: 0, 2, 4...
  [DOUBLE, 'Double', "what fits Double can't be worked out for every `half`: give it a value, Double(half: ...)"],
  ['pattern Other(than: nat, value) where value != than is nat', 'Other', "what fits Other can't be worked out for every `than`: give it a value, Other(than: ...)"],
  [DOUBLE, 'Double(half: 2) & 5', '`Double(half: 2) & 5` can never match: nothing fits both'],
  ['pattern Square(of: nat, value) where value * value == of is nat', 'Square(of: 9)', "what fits Square(of: 9) can't be worked out from its `where`"],
  ['pattern Middle(value) where value == 4 - value is nat', 'Middle', "what fits Middle can't be worked out from its `where`"],
  // `value` isn't given like the others
  [DOUBLE, 'Double(half: 2, value: 4)', "Double: `value` is what's before the colon, so it can't be given"],
  // the definition itself, also if nothing uses it
  ['pattern A where value == 3 is nat', '1', 'to use `value`, list it with the parameters: A(value)'],
  ['pattern A(n: nat) where value == n is nat', '1', 'to use `value`, list it with the parameters: A(n, value)'],
  ['pattern A(value) where value == m is nat', '1', 'unknown name `m`'],
  ['pattern A(value) where value == "a" is nat', '1', 'these are never the same: `value`, which is nat, and "a"'],
  ['pattern A(value) where value == 1 + value is text', '1', 'arithmetic needs numbers, got `value`, which is text'],
  ['pattern A(value) where bool(value) is nat', '1', 'this can never be true: `value`, which is nat, never fits bool'],
]
