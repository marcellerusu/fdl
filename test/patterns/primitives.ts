import fc from 'fast-check'
import { pattern } from './pattern.ts'

// a whole number from 0 up, written the one way it can be
export const nat = pattern({ n: fc.nat() }, ({ n }) => ({
  src: 'nat',
  matches: ['0', `${n}`],
  doesNotMatch: ['', '-1', '1.5', '3.0', '007', '0x3', '1e1', ' 3', 'abc'],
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
