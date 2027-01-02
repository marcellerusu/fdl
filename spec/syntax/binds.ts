import { p, syntax, word } from './syntax.ts'
import { valuePattern } from './value_patterns.ts'

// ---- a bind in a definition: a name, and the pattern its value matches --------

export const bind = syntax({ name: word, pattern: valuePattern }, ({ name, pattern }) => ({
  in: p`${name}: ${pattern}`,
  out: { id: name, pattern: pattern.out },
}))

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  'age': '1:4: expected ":", found end of file',
  'age nat': '1:5: expected ":", found "nat"',
  'age:': '1:5: expected a pattern, found end of file',
  'nat: nat': "1:1: `nat` is a reserved word: it can't be used as a name",
  '1: nat': '1:1: expected a bind name, found "1"',
  'age: y + 1': '1:8: expected nothing more, found "+"',
}
