import fc from 'fast-check'
import { pattern } from './pattern.ts'

// ---- & : only what fits both ----------------------------------------------------

export const andLimits = pattern({ min: fc.nat(), more: fc.nat() }, ({ min, more }) => ({
  src: `nat(min: ${min}) & nat(max: ${min + more})`,
  matches: [`${min}`, `${min + more}`],
  doesNotMatch: [`${min - 1}`, `${min + more + 1}`, ''],
}))

export const andValues = pattern({}, () => ({
  src: '(1 | 2 | 3) & (2 | 3 | 4)',
  matches: ['2', '3'],
  doesNotMatch: ['1', '4', ''],
}))

export const andThree = pattern({}, () => ({
  src: 'nat(min: 3) & nat(max: 9) & (1 | 5 | 20)',
  matches: ['5'],
  doesNotMatch: ['1', '4', '20'],
}))

// every nat is a text, so this is a nat
export const andText = pattern({ n: fc.nat() }, ({ n }) => ({
  src: 'nat & text',
  matches: [`${n}`, '0'],
  doesNotMatch: ['', 'a', '007', '1.5'],
}))

export const andBool = pattern({}, () => ({
  src: 'bool & ("true" | "mixed")',
  matches: ['true'],
  doesNotMatch: ['false', 'mixed'],
}))

export const andLengths = pattern({}, () => ({
  src: 'text(length: nat(min: 3)) & text(length: nat(max: 5))',
  matches: ['abc', 'abcde'],
  doesNotMatch: ['', 'ab', 'abcdef'],
}))

// a nat with two digits
export const andNatLength = pattern({}, () => ({
  src: 'nat & text(length: 2)',
  matches: ['10', '99'],
  doesNotMatch: ['9', '100', '07', 'ab', ''],
}))

export const andNatLengthOne = pattern({}, () => ({
  src: 'text(length: 1) & nat',
  matches: ['0', '9'],
  doesNotMatch: ['10', 'a', ''],
}))

// also when it's too big for JavaScript to count with
export const andBigNat = pattern({}, () => ({
  src: 'nat & text(length: 17)',
  matches: ['10000000000000000', '99999999999999999'],
  doesNotMatch: ['9999999999999999', '100000000000000000'],
}))

export const andStringLength = pattern({}, () => ({
  src: '("ab" | "abc") & text(length: 3)',
  matches: ['abc'],
  doesNotMatch: ['ab', 'xyz'],
}))

// ---- with | -----------------------------------------------------------------------

export const andBeforeOr = pattern({}, () => ({
  src: '1 | nat(min: 3) & nat(max: 4)',
  matches: ['1', '3', '4'],
  doesNotMatch: ['2', '5'],
}))

// a part that nothing fits is left out. It's a mistake only if that leaves nothing
export const andNothingLeftOut = pattern({}, () => ({
  src: '1 & 2 | 3',
  matches: ['3'],
  doesNotMatch: ['1', '2'],
}))

// ---- computed limits can leave nothing. Written out, that's a mistake ------------------

export const andComputed = pattern({ n: fc.integer({ min: 3, max: 1000 }) }, ({ n }) => ({
  src: 'nat(min: n) & nat(max: 2)',
  given: { n },
  matches: [],
  doesNotMatch: ['0', '2', '3', `${n}`],
}))

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  '1 & 2': '`1 & 2` can never match: nothing fits both',
  'nat & bool': '`nat & bool` can never match: nothing fits both',
  '"" & nat': '`"" & nat` can never match: nothing fits both',
  '(1 | 2) & (3 | 4)': '`(1 | 2) & (3 | 4)` can never match: nothing fits both',
  'nat(min: 5) & nat(max: 3)': '`nat(min: 5) & nat(max: 3)` can never match: nothing fits both',
  'text(length: 2) & text(length: 3)': '`text(length: 2) & text(length: 3)` can never match: nothing fits both',
  '"abc" & text(length: 2)': '`"abc" & text(length: 2)` can never match: nothing fits both',
  'nat(max: 9) & text(length: 2)': '`nat(max: 9) & text(length: 2)` can never match: nothing fits both',
  'nat(min: 1000) & text(length: 2)': '`nat(min: 1000) & text(length: 2)` can never match: nothing fits both',
  '(1 | 2) & (2 | 3) & (1 | 3)': '`(1 | 2) & (2 | 3) & (1 | 3)` can never match: nothing fits all of them',
  '1 & 2 | 3 & 4': '`1 & 2 | 3 & 4` can never match',
}
