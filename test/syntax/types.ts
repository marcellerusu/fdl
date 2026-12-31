import fc from 'fast-check'
import { p, syntax, word } from './syntax.ts'

// ---- types ------------------------------------------------------------------

export const builtin = syntax({ name: fc.constantFrom('nat', 'bool', 'text', 'rawstring') }, ({ name }) => ({
  in: name,
  out: `#${name}`,
}))

export const userDefined = syntax({ name: word }, ({ name }) => ({
  in: name,
  out: { kind: 'id', id: name },
}))

export const type = fc.oneof(builtin, userDefined)

// ---- definitions ------------------------------------------------------------

const cases = fc.array(word, { minLength: 1, maxLength: 4 })

export const enumDefinition = syntax({ name: word, cases }, ({ name, cases }) => ({
  in: p`enum ${name} { ${cases} }`,
  out: { kind: 'enum_definition', id: name, cases },
}))

export const enumTrailingComma = syntax({ name: word, cases }, ({ name, cases }) => ({
  in: p`enum ${name} { ${cases}, }`,
  out: { kind: 'enum_definition', id: name, cases },
}))

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  'enum { open }': '1:6: expected an enum name, found "{"',
  'enum all { open }': "1:6: `all` is a reserved word: it can't be used as a name",
  'enum Filter { all, done }': "1:15: `all` is a reserved word: it can't be used as a name",
  'enum Filter { done, all }': "1:21: `all` is a reserved word: it can't be used as a name",
  'enum State {}': '1:13: expected an enum case, found "}"',
  'enum State open': '1:12: expected "{", found "open"',
  'enum State { open flagged }': '1:19: expected "}", found "flagged"',
  'enum State { "open" }': '1:14: expected an enum case, found "open"',
  'enum State { open': '1:18: expected "}", found end of file',
}
