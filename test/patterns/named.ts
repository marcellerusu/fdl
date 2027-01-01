import fc from 'fast-check'
import { pattern } from './pattern.ts'

const AGE = 'pattern HumanAge is nat(max: 120)'
const DIGIT = 'pattern Digit is nat(min: 1, max: 9)'
const STATUS = 'pattern Status is "todo" | "in progress" | "done"'

// ---- a name means what it's defined as ----------------------------------------------

export const named = pattern({ age: fc.nat(120) }, ({ age }) => ({
  define: AGE,
  src: 'HumanAge',
  matches: [`${age}`, '0', '120'],
  doesNotMatch: ['121', '-1', '07', 'old', ''],
}))

export const namedUnion = pattern({}, () => ({
  define: STATUS,
  src: 'Status',
  matches: ['todo', 'in progress', 'done'],
  doesNotMatch: ['tood', 'Done', 'in  progress', ''],
}))

export const namedOne = pattern({}, () => ({
  define: 'pattern Any is text',
  src: 'Any',
  matches: ['', 'a', '3'],
  doesNotMatch: [],
}))

export const namedCalled = pattern({}, () => ({
  define: DIGIT,
  src: 'Digit()',
  matches: ['1', '9'],
  doesNotMatch: ['0', '10', ''],
}))

// ---- it goes wherever a pattern about values does --------------------------------------

export const namedInOr = pattern({}, () => ({
  define: DIGIT,
  src: 'Digit | "none"',
  matches: ['1', '9', 'none'],
  doesNotMatch: ['0', '10', ''],
}))

export const namedInAnd = pattern({}, () => ({
  define: DIGIT,
  src: 'Digit & nat(min: 8)',
  matches: ['8', '9'],
  doesNotMatch: ['7', '10'],
}))

// the whole of it goes first, without brackets: this isn't "todo" | "in progress" | "done" & text(length: 4)
export const namedIsWhole = pattern({}, () => ({
  define: STATUS,
  src: 'Status & text(length: 4)',
  matches: ['todo', 'done'],
  doesNotMatch: ['in progress'],
}))

export const namedAsLength = pattern({}, () => ({
  define: DIGIT,
  src: 'text(length: Digit)',
  matches: ['a', 'abcdefghi'],
  doesNotMatch: ['', 'abcdefghij'],
}))

// ---- it can be made from others, in any order --------------------------------------------

export const namedFromOthers = pattern({}, () => ({
  define: `pattern Cell is Low | "x" pattern Low is Digit & nat(max: 3) ${DIGIT}`,
  src: 'Cell',
  matches: ['1', '3', 'x'],
  doesNotMatch: ['0', '4', '9'],
}))

// ---- mistakes: a definition, and what's wrong with it ----------------------------------------

export const mistakes = {
  'pattern A is 1 & 2': '`1 & 2` can never match: nothing fits both',
  'pattern A is nat(min: 5, max: 3)': '`nat(min: 5, max: 3)` can never match: its `min` is more than its `max`',
  'pattern A is B': 'unknown pattern `B`',
  'pattern A is A': '`A` is defined as itself',
  'pattern A is 1 | A': '`A` is defined as itself',
  'pattern A is B pattern B is C | 1 pattern C is A': '`A` is defined as itself, through `B` and `C`',
  'pattern A is B & nat(max: 3) pattern B is nat(min: 4)': '`B & nat(max: 3)` can never match: nothing fits both',
}
