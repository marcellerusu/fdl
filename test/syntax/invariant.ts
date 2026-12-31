import fc from 'fast-check'
import { condition } from './conditions.ts'
import { alone, call, pattern } from './patterns.ts'
import { p, syntax, word } from './syntax.ts'
import { type } from './types.ts'

// ---- statements that only check ---------------------------------------------

export const assert = syntax({ a: condition }, ({ a }) => ({
  in: p`assert ${a}`,
  out: { kind: 'assert', conditions: [a.out] },
}))

export const assertAnd = syntax({ a: condition, b: condition, c: condition }, ({ a, b, c }) => ({
  in: p`assert ${a} and ${b} and ${c}`,
  out: { kind: 'assert', conditions: [a.out, b.out, c.out] },
}))

const asserts = fc.oneof(assert, assertAnd)

export const forEach = syntax({ read: call, all: pattern, a: asserts, b: asserts }, ({ read, all, a, b }) => ({
  in: p`for ${read} in all(${all}) { ${a} ${b} }`,
  out: { kind: 'for', read: read.out, in: { kind: 'all', pattern: all.out }, where: [], body: [a.out, b.out] },
}))

export const forWhere = syntax({ read: call, name: word, a: condition, b: condition, body: asserts }, ({ read, name, a, b, body }) => ({
  in: p`for ${read} in ${name} where ${a} and ${b} { ${body} }`,
  out: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [a.out, b.out], body: [body.out] },
}))

export const forEmpty = syntax({ read: call, name: word }, ({ read, name }) => ({
  in: p`for ${read} in ${name} {}`,
  out: { kind: 'for', read: read.out, in: { kind: 'id', id: name }, where: [], body: [] },
}))

export const within = syntax({ pattern: alone, a: asserts, b: asserts }, ({ pattern, a, b }) => ({
  in: p`within ${pattern} { ${a} ${b} }`,
  out: { kind: 'within', pattern: pattern.out, body: [a.out, b.out] },
}))

export const withinEmpty = syntax({ pattern: alone }, ({ pattern }) => ({
  in: p`within ${pattern} {}`,
  out: { kind: 'within', pattern: pattern.out, body: [] },
}))

export const match = syntax({ name: word, a: word, b: word, body: asserts }, ({ name, a, b, body }) => ({
  in: p`match ${name} { .${a} { ${body} } .${b} {} }`,
  out: {
    kind: 'match',
    value: { kind: 'id', id: name },
    arms: [
      { case: a, body: [body.out] },
      { case: b, body: [] },
    ],
  },
}))

export const matchEmpty = syntax({ name: word }, ({ name }) => ({
  in: p`match ${name} {}`,
  out: { kind: 'match', value: { kind: 'id', id: name }, arms: [] },
}))

const blocks = fc.oneof(forEach, forWhere, forEmpty, within, withinEmpty, match, matchEmpty)

// a for right after an assert is the next statement
export const nested = syntax({ name: word, arm: word, pattern: alone, a: asserts, b: blocks, c: blocks }, ({ name, arm, pattern, a, b, c }) => ({
  in: p`match ${name} {
    .${arm} {
      within ${pattern} {
        ${a}
        ${b}
      }
      ${c}
    }
  }`,
  out: {
    kind: 'match',
    value: { kind: 'id', id: name },
    arms: [{ case: arm, body: [{ kind: 'within', pattern: pattern.out, body: [a.out, b.out] }, c.out] }],
  },
}))

export const check = fc.oneof(asserts, blocks, nested)

// ---- definitions ------------------------------------------------------------

export const invariant = syntax({ name: word, body: check }, ({ name, body }) => ({
  in: p`invariant ${name}() { ${body} }`,
  out: { kind: 'invariant_definition', id: name, binds: [], where: [], body: [body.out] },
}))

export const invariantWhere = syntax(
  { name: word, x: word, xType: type, y: word, yType: type, a: condition, b: condition, c: check, d: check },
  ({ name, x, xType, y, yType, a, b, c, d }) => ({
    in: p`invariant ${name}(${x}: ${xType}, ${y}: ${yType},)
      where ${a} and ${b}
    {
      ${c}
      ${d}
    }`,
    out: {
      kind: 'invariant_definition',
      id: name,
      binds: [
        { id: x, type: xType.out },
        { id: y, type: yType.out },
      ],
      where: [a.out, b.out],
      body: [c.out, d.out],
    },
  }),
)

export const invariantEmpty = syntax({ name: word }, ({ name }) => ({
  in: p`invariant ${name}() {}`,
  out: { kind: 'invariant_definition', id: name, binds: [], where: [], body: [] },
}))

// ---- mistakes ---------------------------------------------------------------

const CONDITION = 'expected some(...), none(...), len(...) == ... or a comparison (a == b, a != b)'

export const statementMistakes = {
  '': '1:1: expected a statement, found end of file',
  'x': '1:1: expected a statement, found "x"',
  'some(p)': '1:1: expected a statement, found "some"',
  '{}': '1:1: expected a statement, found "{"',
  'assert': `1:7: ${CONDITION}, found end of file`,
  'assert x': `1:8: ${CONDITION}, found "x"`,
  'assert x == 1 and': `1:18: ${CONDITION}, found end of file`,
  'assert x == 1, y == 1': '1:14: expected nothing more, found ","',
  'for': '1:4: expected a value, found end of file',
  'for in p {}': '1:5: expected a value, found the reserved word `in`',
  'for c() {}': '1:9: expected "in", found "{"',
  'for c() in p': '1:13: expected "{", found end of file',
  'for c() in p where {}': `1:20: ${CONDITION}, found "{"`,
  'for c() in p { assert x == 1': '1:29: expected a statement, found end of file',
  'within {}': '1:8: expected a value, found "{"',
  'within 3 {}': '1:8: expected a pattern, found "3"',
  'within p': '1:9: expected "{", found end of file',
  'match {}': '1:7: expected the name of an enum value, found "{"',
  'match State.open {}': '1:12: expected "{", found "."',
  'match x { open {} }': '1:11: expected a case, e.g. .open { ... }, found "open"',
  'match x { . {} }': '1:13: expected an enum case, found "{"',
  'match x { .open }': '1:17: expected "{", found "}"',
  'match x { .open {}': '1:19: expected a case, e.g. .open { ... }, found end of file',
}

export const mistakes = {
  'invariant': '1:10: expected an invariant name, found end of file',
  'invariant all() {}': "1:11: `all` is a reserved word: it can't be used as a name",
  'invariant i {}': '1:13: expected "(", found "{"',
  'invariant i(x) {}': '1:14: expected ":", found ")"',
  'invariant i()': '1:14: expected "{", found end of file',
  'invariant i() where {}': `1:21: ${CONDITION}, found "{"`,
  'invariant i() assert x == 1': '1:15: expected "{", found "assert"',
  'invariant i() { assert x == 1': '1:30: expected a statement, found end of file',
  'invariant i() {}}': '1:17: expected nothing more, found "}"',
  'invariants i() {}': '1:1: expected enum, pattern, behaviour or invariant, found "invariants"',
}
