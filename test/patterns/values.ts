import fc from 'fast-check'
import { pattern } from './pattern.ts'

// what goes between quotes without escaping it
const words = fc.stringMatching(/^[A-Z][a-z ]{0,6}$/)

// ---- one value: only itself ---------------------------------------------------

export const number = pattern({ n: fc.nat() }, ({ n }) => ({
  src: `${n}`,
  matches: [`${n}`],
  doesNotMatch: [`${n + 1}`, `${n}.0`, `0${n}`, ''],
}))

export const string = pattern({ s: words }, ({ s }) => ({
  src: `"${s}"`,
  matches: [s],
  doesNotMatch: [`${s}!`, s.toLowerCase(), ''],
}))

// the same value as without the quotes
export const quoted = pattern({ v: fc.oneof(fc.nat().map(String), fc.constantFrom('true', 'false')) }, ({ v }) => ({
  src: `"${v}"`,
  matches: [v],
  doesNotMatch: [`${v}!`, ''],
}))

export const yes = pattern({}, () => ({
  src: 'true',
  matches: ['true'],
  doesNotMatch: ['false', 'True', ''],
}))

// ---- | : any of them ------------------------------------------------------------

export const orNumbers = pattern({ n: fc.nat() }, ({ n }) => ({
  src: `${n} | ${n + 1} | ${n + 5}`,
  matches: [`${n}`, `${n + 1}`, `${n + 5}`],
  doesNotMatch: [`${n + 2}`, `${n + 6}`, ''],
}))

export const orStrings = pattern({ a: words, b: words }, ({ a, b }) => ({
  src: `"${a}" | "${b}"`,
  matches: [a, b],
  doesNotMatch: [`${a}!`, `${b}!`, ''],
}))

export const orMixed = pattern({ n: fc.nat() }, ({ n }) => ({
  src: 'nat | bool | "99+"',
  matches: [`${n}`, 'true', '99+'],
  doesNotMatch: ['98+', '-1', ''],
}))

// every nat is a text, so this is any text
export const orText = pattern({ s: fc.string() }, ({ s }) => ({
  src: 'nat | text',
  matches: [s, '3', ''],
  doesNotMatch: [],
}))
