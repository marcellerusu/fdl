import fc from 'fast-check'
import { pattern } from './pattern.ts'

const AT_MOST = 'pattern AtMost(n: nat) is nat(max: n)'
const BETWEEN = `${AT_MOST} pattern Between(lo: nat, hi: nat) is nat(min: lo) & AtMost(n: hi)`

// ---- a pattern with binds means its body, with what they're given in their place ------------

export const called = pattern({ n: fc.nat() }, ({ n }) => ({
  define: AT_MOST,
  src: `AtMost(n: ${n})`,
  matches: ['0', `${n}`],
  doesNotMatch: [`${n + 1}`, '-1', 'a', ''],
}))

// in any order, as in any call
export const calledSeveral = pattern({ lo: fc.nat(), more: fc.nat() }, ({ lo, more }) => ({
  define: BETWEEN,
  src: `Between(hi: ${lo + more}, lo: ${lo})`,
  matches: [`${lo}`, `${lo + more}`],
  doesNotMatch: [`${lo - 1}`, `${lo + more + 1}`, ''],
}))

export const calledComputed = pattern({ n: fc.nat() }, ({ n }) => ({
  define: 'pattern Around(n: nat) is nat(min: n - 1, max: n + 1)',
  src: 'Around(n: x + 5)',
  given: { x: n },
  matches: [`${n + 4}`, `${n + 6}`],
  doesNotMatch: [`${n + 3}`, `${n + 7}`],
}))

// a name alone is for the bind with that name, and it's the caller's: the definition's `n` is another one
export const calledByName = pattern({ n: fc.nat() }, ({ n }) => ({
  define: `${AT_MOST} pattern Less(n: nat) is AtMost(n: n - 1)`,
  src: 'Less(n)',
  given: { n: n + 1 },
  matches: ['0', `${n}`],
  doesNotMatch: [`${n + 1}`],
}))

export const calledJoined = pattern({}, () => ({
  define: BETWEEN,
  src: 'Between(lo: 3, hi: 9) & AtMost(n: 4) | "none"',
  matches: ['3', '4', 'none'],
  doesNotMatch: ['2', '5', '9'],
}))

// a bind can be one of the values
export const calledWithValue = pattern({}, () => ({
  define: 'pattern OrNone(only: text) is only | "none"',
  src: 'OrNone(only: "a b")',
  matches: ['a b', 'none'],
  doesNotMatch: ['a', 'only', ''],
}))

// ---- a bind can be given a pattern, where a pattern can go ---------------------------------

export const calledWithPattern = pattern({}, () => ({
  define: 'pattern Sized(size: nat) is text(length: size)',
  src: 'Sized(size: 2 | nat(min: 4))',
  matches: ['ab', 'abcd'],
  doesNotMatch: ['', 'a', 'abc'],
}))

// some nat up to 5, so nothing above it
export const calledUpTo = pattern({}, () => ({
  define: AT_MOST,
  src: 'AtMost(n: nat(max: 5))',
  matches: ['0', '5'],
  doesNotMatch: ['6', 'a'],
}))

// ---- what's left out has some value, the same everywhere, as in any pattern -------------------

// there's always a big enough n
export const open = pattern({ n: fc.nat() }, ({ n }) => ({
  define: AT_MOST,
  src: 'AtMost()',
  matches: ['0', `${n}`],
  doesNotMatch: ['-1', '1.5', 'a', ''],
}))

export const openWithoutBrackets = pattern({ n: fc.nat() }, ({ n }) => ({
  define: AT_MOST,
  src: 'AtMost',
  matches: ['0', `${n}`],
  doesNotMatch: ['-1', '1.5', 'a', ''],
}))

export const openSome = pattern({}, () => ({
  define: BETWEEN,
  src: 'Between(lo: 5)',
  matches: ['5', '1000'],
  doesNotMatch: ['4', 'a'],
}))

// its own pattern still counts
export const openWithin = pattern({}, () => ({
  define: 'pattern UpTo(n: nat(max: 10)) is nat(max: n)',
  src: 'UpTo',
  matches: ['0', '10'],
  doesNotMatch: ['11'],
}))

export const openLength = pattern({}, () => ({
  define: 'pattern Sized(size: nat(min: 2)) is text(length: size)',
  src: 'Sized',
  matches: ['ab', 'abcdefgh'],
  doesNotMatch: ['', 'a'],
}))

// one value for both limits
export const openTwice = pattern({}, () => ({
  define: 'pattern Around(n: nat) is nat(min: n - 1, max: n + 1)',
  src: 'Around(n: nat(min: 5))',
  matches: ['4', '5', '1000'],
  doesNotMatch: ['3'],
}))

// a bind that's one of the values, in a length
export const openInLength = pattern({}, () => ({
  define: 'pattern OrSix(n: nat(max: 2)) is n | 6',
  src: 'text(length: OrSix)',
  matches: ['', 'a', 'ab', 'abcdef'],
  doesNotMatch: ['abc', 'abcdefg'],
}))

export const openWithGaps = pattern({}, () => ({
  define: 'pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1)',
  src: 'Start(k: nat(max: 2))',
  matches: ['0', '1', '10', '11', '20', '21'],
  doesNotMatch: ['2', '9', '12', '22', '30'],
}))

// ---- what a bind is given has to fit its own pattern too ------------------------------------

// computed, it may not. Then nothing fits
export const calledOutside = pattern({ n: fc.integer({ min: 11, max: 1000 }) }, ({ n }) => ({
  define: 'pattern UpTo(n: nat(max: 10)) is nat(max: n)',
  src: 'UpTo(n: n)',
  given: { n },
  matches: [],
  doesNotMatch: ['0', '10', `${n}`],
}))

// ---- mistakes: a call, with the definitions it uses -------------------------------------------

export const mistakes: [define: string, src: string, message: string][] = [
  [AT_MOST, 'AtMost(3)', "AtMost(n): this argument needs a label, the parameter it's for, e.g. n: ..."],
  [AT_MOST, 'AtMost(max: 3)', 'AtMost(n) has no parameter `max`'],
  [AT_MOST, 'AtMost(n: 1, n: 2)', 'AtMost(n): `n` is given twice'],
  [AT_MOST, 'AtMost(n: "a")', 'AtMost: `n` is a nat, got "a"'],
  [AT_MOST, 'AtMost(n: -1)', 'AtMost: `n` is a nat, got -1'],
  [AT_MOST, 'AtMost(n: 3) & nat(min: 4)', '`AtMost(n: 3) & nat(min: 4)` can never match: nothing fits both'],
  [BETWEEN, 'Between(lo: 5, hi: 3)', '`Between(lo: 5, hi: 3)` can never match'],
  ['pattern UpTo(n: nat(max: 10)) is nat(max: n)', 'UpTo(n: 20)', 'UpTo: `n` is nat(max: 10), got 20'],
  ['pattern Digit is nat(min: 1, max: 9)', 'Digit(n: 3)', 'Digit() has no parameter `n`'],
  // with no end of values for `k`, there's no end of gaps: 0, 1, 10, 11, 20, 21...
  ['pattern Start(k: nat) is nat(min: 10 * k, max: 10 * k + 1)', 'Start', "what fits Start can't be worked out for every `k`: give it a value, Start(k: ...)"],
  // the definition itself, also if nothing uses it
  ['pattern A(n: nat) is nat(max: m)', '1', 'unknown name `m`'],
  ['pattern A(n: text) is nat(max: n)', '1', '`nat`: `max` is a whole number, got `n`, which is text'],
  ['pattern A(n: nat) is nat(max: n) & (1 & 2)', '1', '`1 & 2` can never match: nothing fits both'],
  ['pattern A(n: nat) is 1 | A(n: n - 1)', '1', '`A` is defined as itself'],
]
