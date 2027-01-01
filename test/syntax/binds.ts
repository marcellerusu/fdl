import fc from 'fast-check'
import { p, syntax, word } from './syntax.ts'
import { enumCase, no, string, whole, yes } from './values.ts'

// ---- a bind in a definition: a name, and the pattern its value matches --------

// a built-in pattern is a name like any other: compile.ts finds out what it refers to
export const builtin = syntax({ name: word, pattern: fc.constantFrom('nat', 'bool', 'text', 'rawstring') }, ({ name, pattern }) => ({
  in: p`${name}: ${pattern}`,
  out: { id: name, pattern: { kind: 'id', id: pattern } },
}))

export const named = syntax({ name: word, pattern: word }, ({ name, pattern }) => ({
  in: p`${name}: ${pattern}`,
  out: { id: name, pattern: { kind: 'id', id: pattern } },
}))

const value = fc.oneof(whole, string, yes, no, enumCase)

export const oneValue = syntax({ name: word, value }, ({ name, value }) => ({
  in: p`${name}: ${value}`,
  out: { id: name, pattern: value.out },
}))

export const orValues = syntax({ name: word, a: value, b: value, c: value }, ({ name, a, b, c }) => ({
  in: p`${name}: ${a} | ${b} | ${c}`,
  out: { id: name, pattern: { kind: 'or', parts: [a.out, b.out, c.out] } },
}))

export const orBuiltin = syntax({ name: word, value }, ({ name, value }) => ({
  in: p`${name}: nat | ${value}`,
  out: { id: name, pattern: { kind: 'or', parts: [{ kind: 'id', id: 'nat' }, value.out] } },
}))

export const bind = fc.oneof(builtin, named, oneValue, orValues, orBuiltin)

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  'age': '1:4: expected ":", found end of file',
  'age nat': '1:5: expected ":", found "nat"',
  'age:': '1:5: expected a pattern, found end of file',
  'age: |': '1:6: expected a pattern, found "|"',
  'age: 1 |': '1:9: expected a pattern, found end of file',
  'age: | 1': '1:6: expected a pattern, found "|"',
  'age: 1 2': '1:8: expected nothing more, found "2"',
  'age: nat text': '1:10: expected nothing more, found "text"',
  'age: where': '1:6: expected a pattern, found the reserved word `where`',
  'nat: nat': "1:1: `nat` is a reserved word: it can't be used as a name",
  '1: nat': '1:1: expected a bind name, found "1"',
}
