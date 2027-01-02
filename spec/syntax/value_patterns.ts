import fc from 'fast-check'
import { brackets, joined } from './joins.ts'
import { later, oneOf, p, syntax, word, type Case } from './syntax.ts'
import { decimal, escapes, id, no, string, value, whole, yes } from './values.ts'

// any of these, inside another
const inner = later(() => valuePattern, id)
const given = later(() => argument, id)

// ---- one value, or a pattern by its name ----------------------------------------

// only itself
export const literal = oneOf(whole, decimal, string, escapes, yes, no)

const BUILTIN = fc.constantFrom('nat', 'bool', 'text', 'rawstring')

// a name like any other: compile.ts finds out what it refers to
export const builtin = syntax({ name: BUILTIN }, ({ name }) => ({
  in: name,
  out: { kind: 'id', id: name },
}))

// ---- calls --------------------------------------------------------------------

export const argsNone = syntax({}, () => ({
  in: '',
  out: [],
}))

export const argLabel = syntax({ label: word, value: given }, ({ label, value }) => ({
  in: p`${label}: ${value}`,
  out: [{ label, value: value.out }],
}))

// only a variable with its parameter's name can go without a label: compile.ts checks that
export const argNoLabel = syntax({ value: given }, ({ value }) => ({
  in: p`${value}`,
  out: [{ label: null, value: value.out }],
}))

export const argsSeveral = syntax({ a: given, label: word, b: given, c: given }, ({ a, label, b, c }) => ({
  in: p`${a}, ${label}: ${b}, ${c},`,
  out: [
    { label: null, value: a.out },
    { label, value: b.out },
    { label: null, value: c.out },
  ],
}))

export const args = oneOf(argsNone, argLabel, argNoLabel, argsSeveral)

// of a pattern of either kind, or of a behaviour
export const call = syntax({ name: word, args }, ({ name, args }) => ({
  in: p`${name}(${args})`,
  out: { kind: 'call', name, args: args.out },
}))

// only a pattern about values can be a built-in one
export const callBuiltin = syntax({ name: BUILTIN, args }, ({ name, args }) => ({
  in: p`${name}(${args})`,
  out: { kind: 'call', name, args: args.out },
}))

// ---- any of them, or several joined ---------------------------------------------------

export const single = oneOf(literal, id, builtin, call, callBuiltin, brackets.where({ a: inner }))

export const valuePattern: Case = oneOf(single, joined.where({ a: single, b: single, c: single }))

// ---- what a call or an attribute is given -----------------------------------------

// any pattern about values, and there a value can also be calculated
const calculated = oneOf(value, single)

export const argument: Case = oneOf(value, inner, joined.where({ a: calculated, b: calculated, c: calculated }))

// ---- mistakes ---------------------------------------------------------------

export const mistakes = {
  '': '1:1: expected a pattern, found end of file',
  '1 |': '1:4: expected a pattern, found end of file',
  '& 1': '1:1: expected a pattern, found "&"',
  '(1 | 2': '1:7: expected ")", found end of file',
  '()': '1:2: expected a pattern, found ")"',
  '1 2': '1:3: expected nothing more, found "2"',
  'nat text': '1:5: expected nothing more, found "text"',
  'where': '1:1: expected a pattern, found the reserved word `where`',
  'nat(': '1:5: unfinished pattern call: expected a name or ")", found end of file',
  'nat(max: )': '1:10: expected a value, found ")"',
  'nat(max: 3': '1:11: expected "," or ")", found end of file',
  'nat(min: 1 max: 3)': '1:12: expected "," or ")", found "max"',
}
