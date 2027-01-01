import fc from 'fast-check'
import { oneOf, p, syntax, word } from './syntax.ts'
import { no, string, value as anyValue, whole, yes } from './values.ts'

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

const value = oneOf(whole, string, yes, no)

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

// limits are written as the arguments of a call are
export const limits = syntax({ name: word, pattern: fc.constantFrom('nat', 'text'), a: word, x: whole, b: word, y: whole }, ({ name, pattern, a, x, b, y }) => ({
  in: p`${name}: ${pattern}(${a}: ${x}, ${b}: ${y},)`,
  out: {
    id: name,
    pattern: {
      kind: 'call',
      name: pattern,
      args: [
        { label: a, value: x.out },
        { label: b, value: y.out },
      ],
    },
  },
}))

export const limitsNone = syntax({ name: word }, ({ name }) => ({
  in: p`${name}: nat()`,
  out: { id: name, pattern: { kind: 'call', name: 'nat', args: [] } },
}))

export const limitNegative = syntax({ name: word, min: whole }, ({ name, min }) => ({
  in: p`${name}: nat(min: -${min})`,
  out: { id: name, pattern: { kind: 'call', name: 'nat', args: [{ label: 'min', value: { kind: 'neg', e: min.out } }] } },
}))

// by another bind, or computed from it
export const limitComputed = syntax({ name: word, max: anyValue }, ({ name, max }) => ({
  in: p`${name}: nat(max: ${max})`,
  out: { id: name, pattern: { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] } },
}))

// a limit can be a pattern itself
export const limitPattern = syntax({ name: word, max: whole }, ({ name, max }) => ({
  in: p`${name}: text(length: nat(max: ${max}))`,
  out: {
    id: name,
    pattern: { kind: 'call', name: 'text', args: [{ label: 'length', value: { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] } }] },
  },
}))

export const limitOr = syntax({ name: word, a: whole, b: whole }, ({ name, a, b }) => ({
  in: p`${name}: text(length: ${a} | ${b})`,
  out: { id: name, pattern: { kind: 'call', name: 'text', args: [{ label: 'length', value: { kind: 'or', parts: [a.out, b.out] } }] } },
}))

export const orLimits = syntax({ name: word, max: whole, value }, ({ name, max, value }) => ({
  in: p`${name}: nat(max: ${max}) | ${value}`,
  out: { id: name, pattern: { kind: 'or', parts: [{ kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] }, value.out] } },
}))

export const andValues = syntax({ name: word, a: value, b: value, c: value }, ({ name, a, b, c }) => ({
  in: p`${name}: ${a} & ${b} & ${c}`,
  out: { id: name, pattern: { kind: 'and', parts: [a.out, b.out, c.out] } },
}))

export const andLimits = syntax({ name: word, min: whole, max: whole }, ({ name, min, max }) => ({
  in: p`${name}: nat(min: ${min}) & nat(max: ${max})`,
  out: {
    id: name,
    pattern: {
      kind: 'and',
      parts: [
        { kind: 'call', name: 'nat', args: [{ label: 'min', value: min.out }] },
        { kind: 'call', name: 'nat', args: [{ label: 'max', value: max.out }] },
      ],
    },
  },
}))

// brackets around one value, or around a whole pattern, change nothing
export const bracketed = syntax({ name: word, value }, ({ name, value }) => ({
  in: p`${name}: (${value})`,
  out: { id: name, pattern: value.out },
}))

export const bind = oneOf(builtin, named, oneValue, orValues, orBuiltin, limits, limitsNone, limitNegative, limitComputed, limitPattern, limitOr, orLimits, andValues, andLimits, bracketed)

// ---- what goes first ----------------------------------------------------------

const a = { kind: 'id', id: 'a' }
const b = { kind: 'id', id: 'b' }
const c = { kind: 'id', id: 'c' }

export const order = {
  '& before |, on the left': { in: 'x: a & b | c', out: { id: 'x', pattern: { kind: 'or', parts: [{ kind: 'and', parts: [a, b] }, c] } } },
  '& before |, on the right': { in: 'x: a | b & c', out: { id: 'x', pattern: { kind: 'or', parts: [a, { kind: 'and', parts: [b, c] }] } } },
  '| in brackets before &': { in: 'x: (a | b) & c', out: { id: 'x', pattern: { kind: 'and', parts: [{ kind: 'or', parts: [a, b] }, c] } } },
  '& in brackets stays apart': { in: 'x: a & (b & c)', out: { id: 'x', pattern: { kind: 'and', parts: [a, { kind: 'and', parts: [b, c] }] } } },
}

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  'age': '1:4: expected ":", found end of file',
  'age: 1..=9': '1:7: expected nothing more, found "."',
  'age nat': '1:5: expected ":", found "nat"',
  'age:': '1:5: expected a pattern, found end of file',
  'age: |': '1:6: expected a pattern, found "|"',
  'age: 1 |': '1:9: expected a pattern, found end of file',
  'age: | 1': '1:6: expected a pattern, found "|"',
  'age: 1 &': '1:9: expected a pattern, found end of file',
  'age: & 1': '1:6: expected a pattern, found "&"',
  'age: 1 & | 2': '1:10: expected a pattern, found "|"',
  'age: (1 | 2': '1:12: expected ")", found end of file',
  'age: ()': '1:7: expected a pattern, found ")"',
  'age: 1 2': '1:8: expected nothing more, found "2"',
  'age: nat text': '1:10: expected nothing more, found "text"',
  'age: where': '1:6: expected a pattern, found the reserved word `where`',
  'age: nat(': '1:10: expected a value, found end of file',
  'age: nat(max: )': '1:15: expected a value, found ")"',
  'age: nat(max: 3': '1:16: expected ")", found end of file',
  'age: nat(min: 1 max: 3)': '1:17: expected ")", found "max"',
  'nat: nat': "1:1: `nat` is a reserved word: it can't be used as a name",
  '1: nat': '1:1: expected a bind name, found "1"',
}
